#import <React/RCTBridgeModule.h>

@interface RCT_EXTERN_MODULE(MiaoxunChatCameraModule, NSObject)
RCT_EXTERN_METHOD(takePhoto:(NSString *)language sendImmediately:(BOOL)sendImmediately resolver:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(releasePhoto:(NSString *)key resolver:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
@end
