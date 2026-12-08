import { Box, Code2, Play } from 'lucide-react';
import { useState, type FormEvent, type ReactNode } from 'react';
import {
  FINAL_STATUSES,
  createDockerJob,
  createJob,
  describeError,
  uploadDockerArchive,
  type JobKind,
} from '../api/jobs.ts';
import { CodeEditor } from '../components/CodeEditor.tsx';
import { DockerJobForm, type DockerSource } from '../components/DockerJobForm.tsx';
import { EditorTabs } from '../components/EditorTabs.tsx';
import { FileExplorer } from '../components/FileExplorer.tsx';
import { JobConsole } from '../components/JobConsole.tsx';
import { PageHeader } from '../components/PageHeader.tsx';
import { VECTOR_ADD_EXAMPLE } from '../examples/vector-add.ts';
import { useJob } from '../hooks/useJob.ts';
import { isValidImageReference } from '../lib/docker.ts';
import {
  checkProject,
  deletePath,
  isAllowedFile,
  languageFor,
  normalizePath,
  projectPayload,
  readUploadedFiles,
  readZip,
  renamePath,
  type ProjectFiles,
  type UploadResult,
} from '../lib/project.ts';

const TIMEOUT_OPTIONS = [10, 30, 60, 120, 300];
const FIRST_FILE = 'vector_add.cu';

/** Warning about the uploaded files that were left out, e.g. "Skipped 2 file(s)...: a.png, b.pdf". */
function skippedNotice(skipped: string[]) {
  if (skipped.length === 0) return null;
  const names = skipped.slice(0, 3).join(', ') + (skipped.length > 3 ? '…' : '');
  return `Skipped ${skipped.length} file(s) that are not source code: ${names}`;
}

/** Text of a time limit in the list: "30 seconds", "1 minute", "5 minutes". */
function formatTimeout(seconds: number) {
  if (seconds < 60) return `${seconds} seconds`;
  const minutes = seconds / 60;
  return `${minutes} minute${minutes > 1 ? 's' : ''}`;
}

export function NewJobPage() {
  const [kind, setKind] = useState<JobKind>('CUDA');

  // Docker image job
  const [dockerSource, setDockerSource] = useState<DockerSource>('registry');
  const [image, setImage] = useState('');
  const [archive, setArchive] = useState<File | null>(null);
  const [command, setCommand] = useState('');
  const [progress, setProgress] = useState<number | null>(null);

  const [files, setFiles] = useState<ProjectFiles>({ [FIRST_FILE]: VECTOR_ADD_EXAMPLE });
  const [tabs, setTabs] = useState<string[]>([FIRST_FILE]);
  const [active, setActive] = useState<string | null>(FIRST_FILE);
  const [notice, setNotice] = useState<string | null>(null);

  const [name, setName] = useState('Vector addition');
  const [timeoutSeconds, setTimeoutSeconds] = useState(60);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [jobId, setJobId] = useState<string | null>(null);

  const { job, error: jobError } = useJob(jobId);
  const busy = submitting || (job !== null && !FINAL_STATUSES.includes(job.status));
  const paths = Object.keys(files);

  // ----- Tabs -----

  function open(path: string) {
    setTabs((prev) => (prev.includes(path) ? prev : [...prev, path]));
    setActive(path);
  }

  function closeTab(path: string) {
    const index = tabs.indexOf(path);
    const next = tabs.filter((p) => p !== path);
    setTabs(next);
    if (active === path) setActive(next[Math.min(index, next.length - 1)] ?? null);
  }

  /** After renaming or deleting, tabs of files that moved or disappeared are updated. */
  function syncTabs(nextFiles: ProjectFiles, map: (path: string) => string | null) {
    const nextTabs = tabs.map(map).filter((p): p is string => p !== null && p in nextFiles);
    setTabs(nextTabs);
    const mappedActive = active ? map(active) : null;
    setActive(mappedActive && mappedActive in nextFiles ? mappedActive : (nextTabs[0] ?? null));
  }

  // ----- Explorer actions -----

  function createFile(rawPath: string): string | null {
    const path = normalizePath(rawPath);
    if (!path) return 'Invalid name';
    if (!isAllowedFile(path)) return 'Use .cu, .cuh, .h, .hpp, .c, .cc, .cpp, .txt or .md';
    if (path in files) return `${path} already exists`;
    setFiles({ ...files, [path]: '' });
    open(path);
    return null;
  }

  function rename(from: string, to: string): string | null {
    const result = renamePath(files, from, to);
    if ('error' in result) return result.error;
    const target = normalizePath(to)!;
    setFiles(result.files);
    syncTabs(result.files, (p) =>
      p === from || p.startsWith(`${from}/`) ? target + p.slice(from.length) : p,
    );
    return null;
  }

  function remove(path: string) {
    const next = deletePath(files, path);
    setFiles(next);
    syncTabs(next, (p) => p);
  }

  /**
   * A folder or a .zip replaces the whole project; loose files are added to it.
   * The job takes the name of the folder or the .zip.
   */
  function applyUpload(
    { files: uploaded, skipped }: UploadResult,
    replace: boolean,
    jobName?: string,
  ) {
    const uploadedPaths = Object.keys(uploaded);
    if (uploadedPaths.length === 0) {
      setNotice('No valid files found (.cu, .cuh, .h, .hpp, .c, .cc, .cpp, .txt or .md).');
      return;
    }
    const next = replace ? uploaded : { ...files, ...uploaded };
    setFiles(next);
    // Open main.cu if there is one; otherwise the first .cu file
    const first =
      uploadedPaths.find((p) => p.split('/').pop() === 'main.cu') ??
      uploadedPaths.find((p) => p.endsWith('.cu')) ??
      uploadedPaths[0];
    setTabs(replace ? [first] : (prev) => (prev.includes(first) ? prev : [...prev, first]));
    setActive(first);
    if (jobName) setName(jobName);
    setNotice(skippedNotice(skipped));
  }

  async function uploadFiles(list: FileList) {
    // When a folder is chosen, each file knows its path inside it ("folder/src/a.cu")
    const folder = list[0]?.webkitRelativePath.split('/')[0];
    applyUpload(await readUploadedFiles(list), Boolean(folder), folder || undefined);
  }

  async function uploadZip(file: File) {
    try {
      applyUpload(await readZip(file), true, file.name.replace(/\.zip$/i, ''));
    } catch {
      setNotice('Could not read the .zip file.');
    }
  }

  // ----- Run -----

  /** Checks what is about to be sent; returns the problem to show, or null. */
  function validate(): string | null {
    if (kind === 'CUDA') return checkProject(files);
    if (dockerSource === 'registry') {
      return isValidImageReference(image) ? null : 'Write a valid image name, e.g. ubuntu:24.04';
    }
    return archive ? null : 'Choose the .tar of the image';
  }

  /** Sends the job in the way each kind needs. */
  function send() {
    const cmd = command.trim() || undefined;
    if (kind === 'CUDA') return createJob(projectPayload(name, timeoutSeconds, files));
    if (dockerSource === 'registry') {
      return createDockerJob({ name, timeoutSeconds, image: image.trim(), command: cmd });
    }
    setProgress(0);
    return uploadDockerArchive(
      { name, timeoutSeconds, command: cmd, archive: archive! },
      setProgress,
    );
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setSubmitError(null);
    const problem = validate();
    if (problem) {
      // The console is cleared so the warning is not mixed with the output of the last job
      setJobId(null);
      setSubmitError(problem);
      return;
    }
    setSubmitting(true);
    try {
      const created = await send();
      setJobId(created.id);
    } catch (err) {
      setJobId(null);
      setSubmitError(describeError(err));
    } finally {
      setSubmitting(false);
      setProgress(null);
    }
  }

  return (
    <>
      <PageHeader title="New job" subtitle="Run a CUDA project or a Docker image on a GPU" />

      <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 gap-5 p-6">
        {/* Left: explorer + editor, and the console */}
        <div className="flex min-w-0 flex-1 flex-col gap-4">
          <div
            role="tablist"
            aria-label="Kind of job"
            className="flex gap-1 self-start rounded-xl bg-slate-200/70 p-1"
          >
            <KindTab
              selected={kind === 'CUDA'}
              onSelect={() => setKind('CUDA')}
              icon={<Code2 className="size-4" />}
              label="CUDA project"
              disabled={busy}
            />
            <KindTab
              selected={kind === 'DOCKER'}
              onSelect={() => setKind('DOCKER')}
              icon={<Box className="size-4" />}
              label="Docker image"
              disabled={busy}
            />
          </div>

          {kind === 'DOCKER' ? (
            <DockerJobForm
              source={dockerSource}
              onSourceChange={setDockerSource}
              image={image}
              onImageChange={setImage}
              archive={archive}
              onArchiveChange={setArchive}
              command={command}
              onCommandChange={setCommand}
              progress={progress}
              disabled={busy}
            />
          ) : (
            <div className="flex min-h-0 flex-1 overflow-hidden rounded-xl border border-slate-800 bg-[#1e1e1e]">
              <FileExplorer
                paths={paths}
                activePath={active}
                onOpen={open}
                onCreate={createFile}
                onRename={rename}
                onDelete={remove}
                onUploadFiles={uploadFiles}
                onUploadZip={uploadZip}
                disabled={busy}
              />
              <div className="flex min-w-0 flex-1 flex-col">
                <EditorTabs tabs={tabs} active={active} onSelect={setActive} onClose={closeTab} />
                <div className="min-h-0 flex-1">
                  {active ? (
                    <CodeEditor
                      path={active}
                      language={languageFor(active)}
                      value={files[active] ?? ''}
                      onChange={(value) => setFiles((prev) => ({ ...prev, [active]: value }))}
                    />
                  ) : (
                    <div className="flex h-full flex-col items-center justify-center gap-2 text-sm text-slate-500">
                      <Code2 className="size-8" />
                      Open a file from the explorer
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {kind === 'CUDA' && notice && (
            <p role="status" className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
              {notice}
            </p>
          )}

          <JobConsole job={job} error={submitError ?? jobError} />
        </div>

        {/* Right: settings and run button */}
        <aside className="flex w-72 shrink-0 flex-col gap-4">
          <section className="rounded-xl border border-slate-200 bg-white p-4">
            <h2 className="mb-4 text-sm font-semibold">Settings</h2>

            <label className="mb-1.5 block text-xs font-medium text-slate-500" htmlFor="job-name">
              Job name
            </label>
            <input
              id="job-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={100}
              required
              className="mb-4 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-brand-500"
            />

            <label className="mb-1.5 block text-xs font-medium text-slate-500" htmlFor="timeout">
              Time limit
            </label>
            <select
              id="timeout"
              value={timeoutSeconds}
              onChange={(e) => setTimeoutSeconds(Number(e.target.value))}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-brand-500"
            >
              {TIMEOUT_OPTIONS.map((seconds) => (
                <option key={seconds} value={seconds}>
                  {formatTimeout(seconds)}
                </option>
              ))}
            </select>
          </section>

          <button
            type="submit"
            disabled={busy || (kind === 'CUDA' && paths.length === 0)}
            className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-brand-500 font-semibold text-white hover:bg-brand-600 disabled:cursor-not-allowed disabled:opacity-60"
          >
            <Play className="size-4" />
            {busy ? 'Running…' : 'Run'}
          </button>

          <p className="text-xs leading-relaxed text-slate-500">
            {kind === 'CUDA' ? (
              <>
                Every <span className="font-mono">.cu</span> file of the project is compiled
                together with <span className="font-mono">nvcc</span> and the program runs on a
                provider&apos;s NVIDIA GPU.
              </>
            ) : (
              <>The image runs on a provider&apos;s NVIDIA GPU, with no need to compile anything.</>
            )}{' '}
            Whatever it prints appears in the console.
          </p>
        </aside>
      </form>
    </>
  );
}

function KindTab({
  selected,
  onSelect,
  icon,
  label,
  disabled,
}: {
  selected: boolean;
  onSelect: () => void;
  icon: ReactNode;
  label: string;
  disabled: boolean;
}) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={selected}
      onClick={onSelect}
      disabled={disabled}
      className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-1.5 text-sm font-medium ${
        selected ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-700'
      }`}
    >
      {icon}
      {label}
    </button>
  );
}
