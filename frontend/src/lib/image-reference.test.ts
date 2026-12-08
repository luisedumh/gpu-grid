import { describe, expect, it } from 'vitest';
import { isImageReference } from './image-reference.ts';

describe('isImageReference', () => {
  it.each([
    'ubuntu',
    'ubuntu:24.04',
    'nvidia/cuda:12.4.1-base-ubuntu22.04',
    'ghcr.io/luisedumh/gpu-grid-agent:1.0',
    'localhost:5000/my_model:latest',
    `pytorch/pytorch@sha256:${'a'.repeat(64)}`,
  ])('accepts %s', (reference) => {
    expect(isImageReference(reference)).toBe(true);
  });

  it.each([
    'Ubuntu',
    'ubuntu:',
    'ubuntu:-x',
    'my image',
    '-ubuntu',
    'a//b',
    'ubuntu@sha256:123',
    `ubuntu:${'a'.repeat(129)}`,
  ])('rejects "%s"', (reference) => {
    expect(isImageReference(reference)).toBe(false);
  });
});
