import React from 'react';
import { View } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import { useRouteElements } from '../ChatRouteContext';
import { styles } from '../../shared/styles';
import { Stack, type OverlayRouteOptions } from './routes';

function SettingsNavScreen() {
  const { settings, callOverlay } = useRouteElements();
  const focused = useIsFocused();
  return (
    <>
      {settings}
      {focused ? callOverlay : null}
    </>
  );
}

function DeleteAccountNavScreen() {
  const { deleteAccount, callOverlay } = useRouteElements();
  const focused = useIsFocused();
  return (
    <>
      {deleteAccount}
      {focused ? callOverlay : null}
    </>
  );
}

function CreateGroupNavScreen() {
  const { createGroup, callOverlay } = useRouteElements();
  const focused = useIsFocused();
  return (
    <>
      {createGroup}
      {focused ? callOverlay : null}
    </>
  );
}

function SearchNavScreen() {
  const { search } = useRouteElements();
  return <>{search}</>;
}

function AddFriendNavScreen() {
  const { addFriend } = useRouteElements();
  return <>{addFriend}</>;
}

function GroupJoinNavScreen() {
  const { groupJoin } = useRouteElements();
  return <>{groupJoin}</>;
}

function ScanNavScreen() {
  const { callOverlay } = useRouteElements();
  return <View style={styles.safeArea}>{callOverlay}</View>;
}

function PublicProfileNavScreen() {
  const { publicProfile } = useRouteElements();
  return <>{publicProfile}</>;
}

export function renderSettingsRoutes() {
  return (
    <>
      <Stack.Screen
        name="Settings"
        component={SettingsNavScreen}
        options={{
          presentation: 'formSheet',
          gestureEnabled: true,
        }}
      />
      <Stack.Screen
        name="DeleteAccount"
        component={DeleteAccountNavScreen}
        options={{
          presentation: 'formSheet',
          gestureEnabled: false,
        }}
      />
    </>
  );
}

export function renderProfileRoutes({
  fadeAnimation,
  statusBarStyle,
  startPendingScan,
}: OverlayRouteOptions & {
  startPendingScan: (scanRoute: 'Scan', routeKey: string) => void;
}) {
  return (
    <>
      <Stack.Screen
        name="CreateGroup"
        component={CreateGroupNavScreen}
        options={{ presentation: 'fullScreenModal' }}
      />
      <Stack.Screen
        name="AddFriend"
        component={AddFriendNavScreen}
        options={{ presentation: 'fullScreenModal' }}
      />
      <Stack.Screen
        name="Search"
        component={SearchNavScreen}
        options={{
          presentation: 'fullScreenModal',
          animation: fadeAnimation,
          gestureEnabled: false,
        }}
      />
      <Stack.Screen
        name="GroupJoin"
        component={GroupJoinNavScreen}
        options={{
          presentation: 'fullScreenModal',
          animation: fadeAnimation,
          gestureEnabled: false,
        }}
      />
      <Stack.Screen
        name="Scan"
        component={ScanNavScreen}
        options={{
          presentation: 'transparentModal',
          animation: 'none',
          gestureEnabled: false,
        }}
        listeners={{
          transitionEnd: ({ data, target }) => {
            if (!data.closing && target) startPendingScan('Scan', target);
          },
        }}
      />
      <Stack.Screen
        name="PublicProfile"
        component={PublicProfileNavScreen}
        options={{
          presentation: 'transparentModal',
          animation: 'none',
          gestureEnabled: false,
          statusBarStyle,
        }}
      />
    </>
  );
}
