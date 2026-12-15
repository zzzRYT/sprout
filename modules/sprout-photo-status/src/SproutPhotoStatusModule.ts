import { NativeModule, requireNativeModule } from 'expo';

export type PhotoAuthorizationStatus =
  | 'notDetermined'
  | 'restricted'
  | 'denied'
  | 'authorized'
  | 'limited'
  | 'unknown';

declare class SproutPhotoStatusModule extends NativeModule {
  getAuthorizationStatus(): PhotoAuthorizationStatus;
  isAppGroupAvailable(groupId: string): boolean;
}

export default requireNativeModule<SproutPhotoStatusModule>('SproutPhotoStatus');
