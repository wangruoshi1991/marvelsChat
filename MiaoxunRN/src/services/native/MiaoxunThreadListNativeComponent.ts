import { codegenNativeComponent } from 'react-native';
import type { CodegenTypes, HostComponent, ViewProps } from 'react-native';

type ReadyEvent = Readonly<{ instanceId: string }>;

export interface NativeProps extends ViewProps {
  instanceId: string;
  updatesPaused?: CodegenTypes.WithDefault<boolean, false>;
  onReady?: CodegenTypes.DirectEventHandler<ReadyEvent>;
}

export default codegenNativeComponent<NativeProps>('MiaoxunThreadList', {
  excludedPlatforms: ['android'],
}) as HostComponent<NativeProps>;
