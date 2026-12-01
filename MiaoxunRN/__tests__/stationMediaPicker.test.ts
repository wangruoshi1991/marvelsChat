import { NativeModules, PermissionsAndroid, Platform } from 'react-native';
import { launchCamera, launchImageLibrary } from 'react-native-image-picker';

import {
  chatImagePickerLimits,
  pickStationImagesFromLibrary,
  pickStationPhotoFromLibrary,
  pickStationVideoFromLibrary,
  releaseChatCameraPhoto,
  takeChatPhoto,
  takeStationPhoto,
} from '../src/services/stationMediaPicker';

const mockedLaunchImageLibrary = launchImageLibrary as jest.MockedFunction<
  typeof launchImageLibrary
>;
const mockedLaunchCamera = launchCamera as jest.MockedFunction<
  typeof launchCamera
>;

describe('station media picker', () => {
  beforeEach(() => jest.clearAllMocks());

  describe('Android camera permission', () => {
    beforeEach(() => {
      jest.replaceProperty(Platform, 'OS', 'android');
    });
    afterEach(() => jest.restoreAllMocks());

    it('waits for the camera grant before opening capture', async () => {
      let grantPermission!: (result: 'granted') => void;
      const permission = jest
        .spyOn(PermissionsAndroid, 'request')
        .mockReturnValue(
          new Promise(resolve => {
            grantPermission = resolve;
          }),
        );
      mockedLaunchCamera.mockResolvedValueOnce({ didCancel: true });

      const capture = takeStationPhoto();

      expect(permission).toHaveBeenCalledWith(
        PermissionsAndroid.PERMISSIONS.CAMERA,
      );
      expect(mockedLaunchCamera).not.toHaveBeenCalled();
      grantPermission('granted');
      await expect(capture).resolves.toBeNull();
      expect(mockedLaunchCamera).toHaveBeenCalledTimes(1);
    });

    it.each([
      [PermissionsAndroid.RESULTS.DENIED, /重试/],
      [PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN, /系统设置/],
    ] as const)(
      'explains a %s result without opening capture',
      async (result, recovery) => {
        jest.spyOn(PermissionsAndroid, 'request').mockResolvedValueOnce(result);
        await expect(takeStationPhoto()).rejects.toThrow(recovery);
        expect(mockedLaunchCamera).not.toHaveBeenCalled();
      },
    );

    it('delegates chat capture to the device camera intent', async () => {
      jest
        .spyOn(PermissionsAndroid, 'request')
        .mockResolvedValueOnce('granted');
      mockedLaunchCamera.mockResolvedValueOnce({ didCancel: true });

      await expect(takeChatPhoto('en', true)).resolves.toBeNull();
      expect(mockedLaunchCamera).toHaveBeenCalledWith(
        expect.objectContaining({
          ...chatImagePickerLimits,
          mediaType: 'photo',
          saveToPhotos: false,
        }),
      );
    });

    it('opens the system library without requesting camera permission', async () => {
      const permission = jest.spyOn(PermissionsAndroid, 'request');
      mockedLaunchImageLibrary.mockResolvedValueOnce({ didCancel: true });
      await expect(pickStationPhotoFromLibrary()).resolves.toBeNull();
      expect(permission).not.toHaveBeenCalled();
    });
  });

  describe('iOS chat camera bridge', () => {
    const camera = { takePhoto: jest.fn(), releasePhoto: jest.fn() };

    beforeEach(() => {
      jest.replaceProperty(Platform, 'OS', 'ios');
      NativeModules.MiaoxunChatCameraModule = camera;
    });

    afterEach(() => {
      delete NativeModules.MiaoxunChatCameraModule;
      jest.restoreAllMocks();
    });

    it('returns a private temp photo and preserves its native cleanup key', async () => {
      camera.takePhoto.mockResolvedValueOnce({
        uri: 'file:///capture.jpg',
        fileName: 'capture.jpg',
        type: 'image/jpeg',
        width: 2560,
        height: 1920,
        fileSize: 2048,
        chatCameraKey: 'native-photo',
      });

      await expect(takeChatPhoto('zh', true)).resolves.toEqual({
        kind: 'image',
        uri: 'file:///capture.jpg',
        originalFilename: 'capture.jpg',
        mimeType: 'image/jpeg',
        width: 2560,
        height: 1920,
        byteSize: 2048,
        chatCameraKey: 'native-photo',
      });
      expect(camera.takePhoto).toHaveBeenCalledWith('zh', true);
      expect(mockedLaunchCamera).not.toHaveBeenCalled();
      await releaseChatCameraPhoto('native-photo');
      expect(camera.releasePhoto).toHaveBeenCalledWith('native-photo');
    });

    it('preserves cancellation and reports native permission errors', async () => {
      camera.takePhoto.mockResolvedValueOnce(null);
      camera.takePhoto.mockRejectedValueOnce(
        new Error('Camera permission denied'),
      );

      await expect(takeChatPhoto('en', false)).resolves.toBeNull();
      await expect(takeChatPhoto('en', true)).rejects.toThrow(
        'Camera permission denied',
      );
      expect(camera.takePhoto).toHaveBeenNthCalledWith(1, 'en', false);
      expect(camera.releasePhoto).not.toHaveBeenCalled();
      expect(mockedLaunchCamera).not.toHaveBeenCalled();
    });
  });

  it('requests a compatible photo representation for iPhone HEIC assets', async () => {
    mockedLaunchImageLibrary.mockResolvedValueOnce({ didCancel: true });

    await pickStationPhotoFromLibrary();

    expect(mockedLaunchImageLibrary).toHaveBeenCalledWith(
      expect.objectContaining({
        assetRepresentationMode: 'compatible',
        mediaType: 'photo',
        selectionLimit: 1,
      }),
    );
  });

  it('limits chat image dimensions while preserving the native camera confirmation and private capture', async () => {
    mockedLaunchImageLibrary.mockResolvedValueOnce({ didCancel: true });
    mockedLaunchCamera.mockResolvedValueOnce({ didCancel: true });

    await pickStationImagesFromLibrary(6, chatImagePickerLimits);
    await takeStationPhoto(chatImagePickerLimits);

    expect(mockedLaunchImageLibrary).toHaveBeenCalledWith(
      expect.objectContaining({ ...chatImagePickerLimits, selectionLimit: 6 }),
    );
    expect(mockedLaunchCamera).toHaveBeenCalledWith(
      expect.objectContaining({
        ...chatImagePickerLimits,
        mediaType: 'photo',
        cameraType: 'back',
        saveToPhotos: false,
      }),
    );
  });

  it('reports a code-only unavailable camera instead of treating it as cancellation', async () => {
    mockedLaunchCamera.mockResolvedValueOnce({
      errorCode: 'camera_unavailable',
    });

    await expect(takeStationPhoto()).rejects.toThrow(/相机.*相册/);
  });

  it('reports a code-only camera permission denial with recovery guidance', async () => {
    mockedLaunchCamera.mockResolvedValueOnce({ errorCode: 'permission' });

    await expect(takeStationPhoto()).rejects.toThrow(/设置.*相机/);
  });

  it('reports a code-only photo permission denial instead of returning no selection', async () => {
    mockedLaunchImageLibrary.mockResolvedValueOnce({ errorCode: 'permission' });

    await expect(pickStationImagesFromLibrary()).rejects.toThrow(/相册.*设置/);
  });

  it('reports a code-only video selection failure', async () => {
    mockedLaunchImageLibrary.mockResolvedValueOnce({ errorCode: 'others' });

    await expect(pickStationVideoFromLibrary()).rejects.toThrow(/选择.*失败/);
  });

  it('does not return assets from a response marked as failed', async () => {
    mockedLaunchImageLibrary.mockResolvedValueOnce({
      errorCode: 'others',
      assets: [{ uri: 'file:///unusable.jpg' }],
    });

    await expect(pickStationPhotoFromLibrary()).rejects.toThrow(/失败/);
  });

  it('preserves native failure detail when the response has no error code', async () => {
    mockedLaunchImageLibrary.mockResolvedValueOnce({
      errorMessage: '无法读取所选文件',
    });

    await expect(pickStationPhotoFromLibrary()).rejects.toThrow(
      '无法读取所选文件',
    );
  });

  it('keeps cancellation distinct from picker errors for photos, videos and camera', async () => {
    mockedLaunchImageLibrary.mockResolvedValueOnce({ didCancel: true });
    mockedLaunchImageLibrary.mockResolvedValueOnce({ didCancel: true });
    mockedLaunchImageLibrary.mockResolvedValueOnce({ didCancel: true });
    mockedLaunchCamera.mockResolvedValueOnce({ didCancel: true });

    await expect(pickStationImagesFromLibrary()).resolves.toEqual([]);
    await expect(pickStationPhotoFromLibrary()).resolves.toBeNull();
    await expect(pickStationVideoFromLibrary()).resolves.toBeNull();
    await expect(takeStationPhoto()).resolves.toBeNull();
  });

  it('still returns a usable normalized photo after successful capture', async () => {
    mockedLaunchCamera.mockResolvedValueOnce({
      assets: [
        {
          uri: 'file:///captured.jpg',
          fileName: 'captured.jpg',
          type: 'image/jpg',
          fileSize: 2048,
          width: 640,
          height: 480,
        },
      ],
    });

    await expect(takeStationPhoto()).resolves.toEqual({
      kind: 'image',
      uri: 'file:///captured.jpg',
      originalFilename: 'captured.jpg',
      mimeType: 'image/jpeg',
      byteSize: 2048,
      width: 640,
      height: 480,
    });
  });
});
