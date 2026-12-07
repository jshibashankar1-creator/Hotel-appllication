const test = require('node:test');
const assert = require('node:assert/strict');
const {
  buildLoopingSlides,
  getActiveGlobalFoodBanners,
  getNextPhysicalIndex,
  getSlideState,
} = require('../src/components/foodBannerCarouselLogic');

test('global API response preserves both active banners and excludes hotel banners', () => {
  const response = {
    success: true,
    count: 3,
    banners: [
      { id: 'global-first', scope: 'global', image: 'https://cdn.test/first.jpg', isActive: true },
      { id: 'hotel-only', scope: 'hotel', hotelId: 'hotel-1', image: 'https://cdn.test/hotel.jpg' },
      { id: 'global-second', scope: 'global', image_url: 'https://cdn.test/second.jpg', is_active: true },
    ],
  };

  assert.deepStrictEqual(
    getActiveGlobalFoodBanners(response).map((banner) => banner.id),
    ['global-first', 'global-second']
  );
});

test('autoplay advances from the first banner to the second', () => {
  const banners = [{ id: 'first' }, { id: 'second' }];
  const slides = buildLoopingSlides(banners, true);
  const nextPhysicalIndex = getNextPhysicalIndex(1, banners.length, true);

  assert.strictEqual(slides[nextPhysicalIndex].id, 'second');
  assert.deepStrictEqual(getSlideState(nextPhysicalIndex, banners.length, true), {
    physicalIndex: 2,
    logicalIndex: 1,
    shouldReset: false,
  });
});

test('autoplay wraps from the second banner to the first cloned slide and resets', () => {
  const banners = [{ id: 'first' }, { id: 'second' }];
  const slides = buildLoopingSlides(banners, true);
  const cloneIndex = getNextPhysicalIndex(2, banners.length, true);

  assert.strictEqual(slides[cloneIndex].id, 'first');
  assert.deepStrictEqual(getSlideState(cloneIndex, banners.length, true), {
    physicalIndex: 1,
    logicalIndex: 0,
    shouldReset: true,
  });
});
