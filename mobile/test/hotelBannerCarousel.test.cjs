const test = require('node:test');
const assert = require('node:assert/strict');
const {
  buildLoopingSlides,
  getSlideState,
  shouldAutoPlay,
} = require('../src/components/hotelBannerCarouselLogic');

test('one active banner is not cloned and does not autoplay', () => {
  assert.deepStrictEqual(buildLoopingSlides([]), []);
  assert.strictEqual(shouldAutoPlay(0, true, true), false);

  const banners = [{ id: 'only' }];

  assert.deepStrictEqual(buildLoopingSlides(banners), banners);
  assert.strictEqual(shouldAutoPlay(1, true, true), false);
  assert.deepStrictEqual(getSlideState(0, 1), {
    physicalIndex: 0,
    logicalIndex: 0,
    shouldReset: false,
  });
});

test('two banners loop forward and backward through cloned slides', () => {
  const first = { id: 'first' };
  const last = { id: 'last' };
  const slides = buildLoopingSlides([first, last]);

  assert.deepStrictEqual(slides, [last, first, last, first]);
  assert.deepStrictEqual(getSlideState(3, 2), {
    physicalIndex: 1,
    logicalIndex: 0,
    shouldReset: true,
  });
  assert.deepStrictEqual(getSlideState(0, 2), {
    physicalIndex: 2,
    logicalIndex: 1,
    shouldReset: true,
  });
  assert.strictEqual(shouldAutoPlay(2, true, true), true);
});

test('three or more banners keep real slide indexes between cloned edges', () => {
  const banners = ['one', 'two', 'three', 'four'];

  assert.deepStrictEqual(buildLoopingSlides(banners), [
    'four', 'one', 'two', 'three', 'four', 'one',
  ]);
  assert.deepStrictEqual(getSlideState(4, 4), {
    physicalIndex: 4,
    logicalIndex: 3,
    shouldReset: false,
  });
  assert.deepStrictEqual(getSlideState(5, 4), {
    physicalIndex: 1,
    logicalIndex: 0,
    shouldReset: true,
  });
});

test('autoplay pauses when the app is backgrounded or the screen is unfocused', () => {
  assert.strictEqual(shouldAutoPlay(3, false, true), false);
  assert.strictEqual(shouldAutoPlay(3, true, false), false);
});
