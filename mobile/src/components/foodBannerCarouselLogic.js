function getBannerImage(banner) {
  const image = banner?.image || banner?.image_url || banner?.imageUrl;
  return typeof image === 'string' ? image.trim() : '';
}

function getActiveFoodBanners(banners) {
  if (!Array.isArray(banners)) return [];
  return banners
    .filter((banner) => (
      banner &&
      banner.isActive !== false &&
      banner.is_active !== false &&
      banner.isPublished !== false &&
      banner.is_published !== false &&
      getBannerImage(banner)
    ))
    .sort((a, b) => (
      (Number(a.displayOrder ?? a.display_order ?? a.sort_order) || 0) -
      (Number(b.displayOrder ?? b.display_order ?? b.sort_order) || 0)
    ));
}

function getActiveGlobalFoodBanners(response) {
  if (!response || response.success !== true || !Array.isArray(response.banners)) {
    throw new Error('Global food banner API response did not contain a banners array.');
  }
  if (response.count !== undefined && Number(response.count) !== response.banners.length) {
    throw new Error('Global food banner API response count does not match its banners array.');
  }

  const globalBanners = response.banners.filter((banner) => {
    if (!banner) return false;
    const scope = String(banner.scope || '').toLowerCase();
    const hotelId = banner.hotelId ?? banner.hotel_id;
    return scope === 'global' || (!scope && !hotelId);
  });
  return getActiveFoodBanners(globalBanners);
}

function buildLoopingSlides(banners, loop) {
  if (!loop || banners.length <= 1) return banners;
  return [banners[banners.length - 1], ...banners, banners[0]];
}

function getSlideState(physicalIndex, bannerCount, loop) {
  if (bannerCount <= 0) {
    return { physicalIndex: 0, logicalIndex: 0, shouldReset: false };
  }
  if (!loop || bannerCount <= 1) {
    const safeIndex = Math.max(0, Math.min(physicalIndex, bannerCount - 1));
    return { physicalIndex: safeIndex, logicalIndex: safeIndex, shouldReset: false };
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

function getNextPhysicalIndex(currentPhysicalIndex, bannerCount, loop) {
  if (bannerCount <= 1) return 0;
  if (!loop) return (currentPhysicalIndex + 1) % bannerCount;
  return currentPhysicalIndex >= bannerCount + 1 ? 2 : currentPhysicalIndex + 1;
}

module.exports = {
  buildLoopingSlides,
  getActiveFoodBanners,
  getActiveGlobalFoodBanners,
  getBannerImage,
  getNextPhysicalIndex,
  getSlideState,
};
