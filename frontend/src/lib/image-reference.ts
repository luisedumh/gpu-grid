/**
 * Image references as Docker writes them:
 * [registry[:port]/]name[/more/names][:tag][@sha256:digest]
 * e.g. "ubuntu:24.04", "nvidia/cuda:12.4.1-base-ubuntu22.04", "ghcr.io/user/app:1.0".
 * Checked piece by piece with small expressions instead of one long regular expression.
 */
const REGISTRY = /^[a-z0-9.-]+(?::\d+)?$/;
const COMPONENT = /^[a-z0-9]+(?:[._-]+[a-z0-9]+)*$/;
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

  const parts = path.split('/');
  if (parts.every((part) => COMPONENT.test(part))) return true;
  // Otherwise the first part may be the registry ("ghcr.io", "localhost:5000")
  const [registry, ...names] = parts;
  return names.length > 0 && REGISTRY.test(registry) && names.every((n) => COMPONENT.test(n));
}
