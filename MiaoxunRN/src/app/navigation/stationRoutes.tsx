import React, { useEffect } from 'react';
import { Platform } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useRouteElements } from '../ChatRouteContext';
import { androidFullScreenSlideOptions } from '../TaskScreen';
import {
  Stack,
  type ChatPageTransitions,
  type OverlayRouteOptions,
  type RootStackParamList,
} from './routes';
import { ImagePreviewScreen } from '../../features/messages/ChatImagePreview';
import { StationPhotoViewer } from '../../features/station/StationPhotoViewer';
import { StationPostComposerScreen } from '../../features/station/StationPostComposerScreen';
import { StationContentScreen } from '../../features/station/StationContentScreen';
import { StationOutfitScreen } from '../../features/station/StationOutfitScreen';

function StationPhotoPreviewNavScreen({
  navigation,
  route,
}: NativeStackScreenProps<RootStackParamList, 'StationPhotoPreview'>) {
  const { stationPhotoPreview, callOverlay } = useRouteElements();
  const { request, callOwnsBack, allowRemoval } = stationPhotoPreview;
  const focused = useIsFocused();
  const ownsRequest =
    request?.sourceKey === route.params.sourceKey &&
    request.initialId === route.params.assetId;
  useEffect(() => {
    if (!ownsRequest && focused) navigation.goBack();
  }, [focused, navigation, ownsRequest]);
  if (!ownsRequest) return null;
  return (
    <ImagePreviewScreen
      callOwnsBack={callOwnsBack}
      allowRemoval={allowRemoval}
      voiceCallOverlay={callOverlay}
    >
      {close => <StationPhotoViewer {...request} onClose={close} />}
    </ImagePreviewScreen>
  );
}

function StationLocationNavScreen() {
  const { stationLocation, callOverlay } = useRouteElements();
  const focused = useIsFocused();
  return (
    <>
      {stationLocation}
      {focused ? callOverlay : null}
    </>
  );
}

function StationProfileEditNavScreen() {
  const { stationProfileEdit, callOverlay } = useRouteElements();
  const focused = useIsFocused();
  return (
    <>
      {stationProfileEdit}
      {focused ? callOverlay : null}
    </>
  );
}

function StationAvatar3dNavScreen() {
  const { stationAvatar3d } = useRouteElements();
  return <>{stationAvatar3d}</>;
}

function StationContentNavScreen({
  route,
}: NativeStackScreenProps<RootStackParamList, 'StationContent'>) {
  const { stationContent } = useRouteElements();
  return stationContent.session.token &&
    stationContent.session.user?.id === route.params.ownerId ? (
    <StationContentScreen {...stationContent} entry={route.params.entry} />
  ) : null;
}

function StationOutfitNavScreen({
  route,
}: NativeStackScreenProps<RootStackParamList, 'StationOutfit'>) {
  const {
    stationOutfit: { ownerId, ...outfit },
  } = useRouteElements();
  return outfit.owner && ownerId === route.params.ownerId ? (
    <StationOutfitScreen {...outfit} />
  ) : null;
}

function StationPostComposerNavScreen({
  route,
}: NativeStackScreenProps<RootStackParamList, 'StationPostComposer'>) {
  const { stationPostComposer } = useRouteElements();
  const { session } = stationPostComposer;
  if (!session.token || session.user?.id !== route.params.ownerId) return null;
  return (
    <StationPostComposerScreen
      key={session.token}
      {...stationPostComposer}
      initialDraft={route.params.draft}
    />
  );
}

export function renderStationPhotoRoute({
  chatPageOptions,
  chatPageListeners,
}: ChatPageTransitions) {
  return (
    <Stack.Screen
      name="StationPhotoPreview"
      component={StationPhotoPreviewNavScreen}
      options={({ route }) => chatPageOptions(route.key, 'light')}
      listeners={chatPageListeners}
    />
  );
}

export function renderStationRoutes({
  reduceMotion,
  fadeAnimation,
  statusBarStyle,
}: OverlayRouteOptions & { reduceMotion: boolean }) {
  return (
    <>
      <Stack.Screen
        name="StationLocation"
        component={StationLocationNavScreen}
        options={{
          presentation: 'formSheet',
          gestureEnabled: true,
        }}
      />
      <Stack.Screen
        name="StationProfileEdit"
        component={StationProfileEditNavScreen}
        options={{
          presentation: 'formSheet',
          gestureEnabled: false,
        }}
      />
      <Stack.Screen
        name="StationAvatar3d"
        component={StationAvatar3dNavScreen}
        options={
          Platform.OS === 'android'
            ? androidFullScreenSlideOptions(reduceMotion)
            : {
                presentation: 'fullScreenModal',
                animation: 'default',
                gestureEnabled: false,
                statusBarStyle: 'light',
              }
        }
      />
      <Stack.Screen
        name="StationContent"
        component={StationContentNavScreen}
        options={{
          presentation:
            Platform.OS === 'android' ? 'transparentModal' : 'fullScreenModal',
          animation: Platform.OS === 'android' ? fadeAnimation : 'fade',
          gestureEnabled: false,
          statusBarStyle: 'light',
        }}
      />
      <Stack.Screen
        name="StationOutfit"
        component={StationOutfitNavScreen}
        options={
          Platform.OS === 'android'
            ? androidFullScreenSlideOptions(reduceMotion)
            : {
                presentation: 'pageSheet',
                animation: 'default',
                gestureEnabled: true,
                statusBarStyle: 'light',
              }
        }
      />
      <Stack.Screen
        name="StationPostComposer"
        component={StationPostComposerNavScreen}
        options={{
          ...(Platform.OS === 'android'
            ? androidFullScreenSlideOptions(reduceMotion)
            : {
                presentation: 'fullScreenModal' as const,
                animation: 'default' as const,
                gestureEnabled: false,
              }),
          statusBarStyle,
        }}
      />
    </>
  );
}
