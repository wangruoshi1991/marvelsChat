#import <React/RCTBridgeModule.h>

@interface RCT_EXTERN_MODULE(MiaoxunChatPhotoLibrary, NSObject)
RCT_EXTERN_METHOD(access:(BOOL)request resolver:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(manageLimited:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(getAlbums:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(list:(nonnull NSNumber *)offset limit:(nonnull NSNumber *)limit albumId:(nullable NSString *)albumId resolver:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(image:(NSString *)identifier size:(nonnull NSNumber *)size export:(BOOL)exportImage resolver:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(originalImage:(NSString *)identifier resolver:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(editedImage:(NSString *)identifier turns:(nonnull NSNumber *)turns x:(nonnull NSNumber *)x y:(nonnull NSNumber *)y width:(nonnull NSNumber *)width height:(nonnull NSNumber *)height resolver:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(release:(NSString *)key resolver:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
@end
