#import <React/RCTViewComponentView.h>
#import <react/renderer/components/MiaoxunThreadListSpec/ComponentDescriptors.h>
#import <react/renderer/components/MiaoxunThreadListSpec/Props.h>

using namespace facebook::react;

@interface MiaoxunBarMaterialComponentView : RCTViewComponentView
@end

@implementation MiaoxunBarMaterialComponentView

+ (ComponentDescriptorProvider)componentDescriptorProvider
{
  return concreteComponentDescriptorProvider<MiaoxunBarMaterialComponentDescriptor>();
}

- (instancetype)initWithFrame:(CGRect)frame
{
  if ((self = [super initWithFrame:frame])) {
    _props = std::make_shared<const MiaoxunBarMaterialProps>();
    self.contentView = [[UIVisualEffectView alloc]
        initWithEffect:[UIBlurEffect effectWithStyle:UIBlurEffectStyleSystemMaterial]];
    self.contentView.userInteractionEnabled = NO;
  }
  return self;
}

- (void)finalizeUpdates:(RNComponentViewUpdateMask)updateMask
{
  [super finalizeUpdates:updateMask];
  const auto &props = static_cast<const MiaoxunBarMaterialProps &>(*_props);
  self.contentView.overrideUserInterfaceStyle =
      props.dark ? UIUserInterfaceStyleDark : UIUserInterfaceStyleLight;
}

@end
