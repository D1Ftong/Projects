import { describe, expect, it } from 'vitest';
import {
  buildPostMessagePayload,
  postPayloadHasTextOrImage,
  resolveOutgoingImageDataUrl,
} from './postMessagePayload.js';

const SAMPLE_IMAGE =
  'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////2wBDAf//////////////////////////////////////////////////////////////////////////////////////wAARCABkAGQDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAv/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFQEBAQAAAAAAAAAAAAAAAAAAAAX/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIRAxEAPwCwAA8A/9k=';

describe('buildPostMessagePayload', () => {
  it('включает image при пустом text (только фото)', () => {
    const p = buildPostMessagePayload('dm:u1:u2', '', {
      image: SAMPLE_IMAGE,
    });
    expect(p.text).toBe('');
    expect(p.image).toBe(SAMPLE_IMAGE);
    expect(postPayloadHasTextOrImage(p)).toBe(true);
  });

  it('не кладёт пустой image', () => {
    const p = buildPostMessagePayload('dm:u1:u2', 'hi', {
      image: '   ',
    });
    expect('image' in p).toBe(false);
  });

  it('текст + image', () => {
    const p = buildPostMessagePayload('dm:u1:u2', 'подпись', {
      image: SAMPLE_IMAGE,
    });
    expect(p.text).toBe('подпись');
    expect(p.image).toBe(SAMPLE_IMAGE);
  });
});

describe('resolveOutgoingImageDataUrl', () => {
  it('приоритет у opts над ref', () => {
    const ref = { current: 'data:ref' };
    expect(resolveOutgoingImageDataUrl('data:opts', ref)).toBe('data:opts');
  });

  it('берёт ref если opts пусто', () => {
    const ref = { current: SAMPLE_IMAGE };
    expect(resolveOutgoingImageDataUrl(undefined, ref)).toBe(SAMPLE_IMAGE);
  });
});
