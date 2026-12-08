/**
 * Docker image reference: [registry[:port]/]name[/more][:tag][@sha256:digest], in lower case.
 * It cannot start with "-", so it can never be taken as an option of the docker command.
 * Checked piece by piece with small expressions instead of one long regular expression,
 * which is easier to read and to change.
 */
const FIRST_COMPONENT = /^[a-z0-9]+(?:[._-][a-z0-9]+)*(?::\d+)?$/; // name or registry[:port]
const COMPONENT = /^[a-z0-9]+(?:(?:[._]|__|-+)[a-z0-9]+)*$/;
const TAG = /^\w[\w.-]{0,127}$/;
const DIGEST = /^sha256:[a-f0-9]{64}$/;

export function isImageReference(reference: string): boolean {
  const at = reference.indexOf('@');
  if (at !== -1 && !DIGEST.test(reference.slice(at + 1))) return false;
  let path = at === -1 ? reference : reference.slice(0, at);

  // A ":" after the last "/" starts the tag ("ubuntu:24.04"); before it, it is a port
  const colon = path.lastIndexOf(':');
  if (colon > path.lastIndexOf('/')) {
    if (!TAG.test(path.slice(colon + 1))) return false;
    path = path.slice(0, colon);
  }

  const [first, ...rest] = path.split('/');
  return FIRST_COMPONENT.test(first) && rest.every((component) => COMPONENT.test(component));
}
