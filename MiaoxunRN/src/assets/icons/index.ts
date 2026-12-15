import type { ImageSourcePropType } from 'react-native';

const asset = (source: ImageSourcePropType) => source;

export const notificationIconAssets = {
  favoriteReminder: asset(require('./notifications/favorite-reminder.png')),
  general: asset(require('./notifications/general.png')),
  orderAssistant: asset(require('./notifications/order-assistant.png')),
} as const;

export const composerIconAssets = {
  imageActive: asset(require('./composer/image-active.png')),
  imageEntry: asset(require('./composer/image-entry.png')),
  imageInactive: asset(require('./composer/image-inactive.png')),
  textEntry: asset(require('./composer/text-entry.png')),
  videoActive: asset(require('./composer/video-active.png')),
  videoEntry: asset(require('./composer/video-entry.png')),
  videoInactive: asset(require('./composer/video-inactive.png')),
} as const;

export const contactIconAssets = {
  back: asset(require('./contacts/back.png')),
} as const;

export const pointIconAssets = {
  banner: asset(require('./points/banner.png')),
  decrease: asset(require('./points/decrease.png')),
  increase: asset(require('./points/increase.png')),
} as const;

export const stationPostIconAssets = {
  comment: asset(require('./station/posts/comment.png')),
  favoriteActive: asset(require('./station/posts/favorite-active.png')),
  favoriteInactive: asset(require('./station/posts/favorite-inactive.png')),
  likeActive: asset(require('./station/posts/like-active.png')),
  likeInactive: asset(require('./station/posts/like-inactive.png')),
  photo: asset(require('./station/posts/photo.png')),
  time: asset(require('./station/posts/time.png')),
} as const;
