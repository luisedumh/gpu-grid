import { describe, expect, it } from 'vitest';
import { isImageReference } from '../../src/schemas/image-reference.js';

describe('isImageReference', () => {
  it.each([
    'ubuntu',
    'ubuntu:24.04',
    'nvidia/cuda:13.0.1-base-ubuntu24.04',
    'ghcr.io/luisedumh/gpu-grid-agent:1.0',
    'localhost:5000/my__model:v1',
    `pytorch/pytorch@sha256:${'a'.repeat(64)}`,
    `pytorch/pytorch:2.5@sha256:${'b'.repeat(64)}`,
  ])('accepts %s', (reference) => {
    expect(isImageReference(reference)).toBe(true);
  });

  it.each([
    '-ubuntu', // would be taken as an option of docker
    '--privileged',
    'Ubuntu',
    'ubuntu:',
    'ubuntu:.x',
    'my image',
    'a//b',
    'host:port/x',
    'ubuntu@sha256:123',
    `ubuntu:${'a'.repeat(129)}`,
  ])('rejects "%s"', (reference) => {
    expect(isImageReference(reference)).toBe(false);
  });
});
