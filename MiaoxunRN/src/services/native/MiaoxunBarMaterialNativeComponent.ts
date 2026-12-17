import { codegenNativeComponent } from 'react-native';
import type { CodegenTypes, HostComponent, ViewProps } from 'react-native';

export interface NativeProps extends ViewProps {
  dark?: CodegenTypes.WithDefault<boolean, false>;
}

export default codegenNativeComponent<NativeProps>('MiaoxunBarMaterial', {
  excludedPlatforms: ['android'],
}) as HostComponent<NativeProps>;
