/**
 * Image references as Docker writes them:
 * [registry[:port]/]name[/more/names][:tag][@sha256:digest]
 * e.g. "ubuntu:24.04", "nvidia/cuda:12.4.1-base-ubuntu22.04", "ghcr.io/user/app:1.0".
 * The backend checks the same thing again (backend/src/schemas/image-reference.ts);
 * here it only gives the user an early warning in the form.
 */
const NAME = /^[a-z0-9]+(?:[._-]+[a-z0-9]+)*$/;
const REGISTRY = /^[a-z0-9.-]+(?::\d+)?$/;
const TAG = /^\w[\w.-]{0,127}$/;
const DIGEST = /^sha256:[a-f0-9]{64}$/;

/** Splits "registry/name:tag@digest" into its pieces (tag and digest may be missing). */
function splitReference(reference: string) {
  const [named, digest, ...extra] = reference.split('@');
  const slash = named.lastIndexOf('/');
  const tagStart = named.indexOf(':', slash + 1);
  return {
    names: (tagStart === -1 ? named : named.slice(0, tagStart)).split('/'),
    tag: tagStart === -1 ? undefined : named.slice(tagStart + 1),
    digest,
    valid: extra.length === 0,
  };
}

export function isImageReference(reference: string): boolean {
  const { names, tag, digest, valid } = splitReference(reference);
  if (!valid || (tag !== undefined && !TAG.test(tag))) return false;
  if (digest !== undefined && !DIGEST.test(digest)) return false;
  // The first piece is either a name or a registry ("ghcr.io", "localhost:5000")
  const [first, ...rest] = names;
  const restOk = rest.every((name) => NAME.test(name));
  return restOk && (NAME.test(first) || (rest.length > 0 && REGISTRY.test(first)));
}
