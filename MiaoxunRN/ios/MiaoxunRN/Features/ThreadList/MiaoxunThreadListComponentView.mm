#import <React/RCTEventEmitter.h>
#import <React/RCTViewComponentView.h>
#import <react/renderer/components/MiaoxunThreadListSpec/ComponentDescriptors.h>
#import <react/renderer/components/MiaoxunThreadListSpec/EventEmitters.h>
#import <react/renderer/components/MiaoxunThreadListSpec/Props.h>

// The app-wide Swift header also declares the audio, location and app delegates.
#import <AVFoundation/AVFoundation.h>
#import <CoreLocation/CoreLocation.h>
#import <React-RCTAppDelegate/RCTDefaultReactNativeFactoryDelegate.h>
#import "MiaoxunRN-Swift.h"

using namespace facebook::react;

@interface MiaoxunThreadListComponentView : RCTViewComponentView
@end

@implementation MiaoxunThreadListComponentView {
  MiaoxunThreadListHost *_host;
}

+ (ComponentDescriptorProvider)componentDescriptorProvider
{
  return concreteComponentDescriptorProvider<MiaoxunThreadListComponentDescriptor>();
}

- (instancetype)initWithFrame:(CGRect)frame
{
  if ((self = [super initWithFrame:frame])) {
    _props = std::make_shared<const MiaoxunThreadListProps>();
    _host = [[MiaoxunThreadListHost alloc] initWithFrame:CGRectZero];
    self.contentView = _host;
  }
  return self;
}

- (void)finalizeUpdates:(RNComponentViewUpdateMask)updateMask
{
  [super finalizeUpdates:updateMask];
  const auto &props = static_cast<const MiaoxunThreadListProps &>(*_props);
  const auto emitter = std::static_pointer_cast<const MiaoxunThreadListEventEmitter>(_eventEmitter);
  // Chat slides over the retained root with Reanimated. Fabric focus covers
  // both animations, including an interactive return that gets cancelled.
  if (!emitter) return;
  BOOL bound = [_host bindScope:[NSString stringWithUTF8String:props.instanceId.c_str()]];
  [_host setNavigationPaused:props.updatesPaused];
  if (bound) {
    emitter->onReady({props.instanceId});
  }
}

- (void)prepareForRecycle
{
  [_host unbind];
  [super prepareForRecycle];
}

@end

static NSString *const actionEvent = @"MiaoxunThreadListAction";

@interface MiaoxunThreadListBridge : RCTEventEmitter
@end

@implementation MiaoxunThreadListBridge {
  BOOL _observing;
}

RCT_EXPORT_MODULE(MiaoxunThreadListBridge)

+ (BOOL)requiresMainQueueSetup { return YES; }
- (dispatch_queue_t)methodQueue { return dispatch_get_main_queue(); }
- (NSArray<NSString *> *)supportedEvents { return @[actionEvent]; }
- (void)startObserving { _observing = YES; }
- (void)stopObserving { _observing = NO; }

- (NSDictionary *)constantsToExport
{
  return @{@"enabled" : @([NSProcessInfo.processInfo.arguments containsObject:@"-MiaoxunSwiftThreadList"])};
}

RCT_EXPORT_METHOD(update:(NSString *)scope snapshot:(NSString *)json)
{
  __weak MiaoxunThreadListBridge *weakSelf = self;
  [MiaoxunThreadListHost updateScope:scope json:json emit:^(NSDictionary *event) {
    MiaoxunThreadListBridge *module = weakSelf;
    if (module && module->_observing) {
      [module sendEventWithName:actionEvent body:event];
    }
  }];
}

RCT_EXPORT_METHOD(reset:(NSString *)scope)
{
  [MiaoxunThreadListHost resetScope:scope];
}

RCT_EXPORT_METHOD(focus:(NSString *)scope identifier:(NSString *)identifier)
{
  [MiaoxunThreadListHost focusScope:scope identifier:identifier];
}

@end
