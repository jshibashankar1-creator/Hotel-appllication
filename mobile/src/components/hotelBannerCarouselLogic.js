function buildLoopingSlides(banners) {
  if (banners.length <= 1) return banners;
  return [banners[banners.length - 1], ...banners, banners[0]];
}

function getSlideState(physicalIndex, bannerCount) {
  if (bannerCount <= 1) {
    return { physicalIndex: 0, logicalIndex: 0, shouldReset: false };
  }
  if (physicalIndex <= 0) {
    return {
      physicalIndex: bannerCount,
      logicalIndex: bannerCount - 1,
      shouldReset: true,
    };
  }
  if (physicalIndex >= bannerCount + 1) {
    return { physicalIndex: 1, logicalIndex: 0, shouldReset: true };
  }
  return {
    physicalIndex,
    logicalIndex: physicalIndex - 1,
    shouldReset: false,
  };
}

function shouldAutoPlay(bannerCount, isFocused, isAppActive) {
  return bannerCount > 1 && isFocused && isAppActive;
}

module.exports = {
  buildLoopingSlides,
  getSlideState,
  shouldAutoPlay,
};
