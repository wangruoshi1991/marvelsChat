import { Alert } from 'react-native';

type DialogAction = {
  text: string;
  onPress?: () => void;
};

type DialogButton = {
  text?: string;
  style?: 'default' | 'cancel' | 'destructive';
  onPress?: () => void;
};

type DialogOptions = NonNullable<Parameters<typeof Alert.alert>[3]>;

type Dialog = {
  title: string;
  message?: string;
  options?: DialogOptions;
};

function showDialog(
  { title, message, options }: Dialog,
  buttons: readonly DialogButton[],
) {
  return new Promise<number | null>(resolve => {
    let settled = false;
    const finish = (choice: number | null) => {
      if (settled) return false;
      settled = true;
      resolve(choice);
      return true;
    };

    Alert.alert(
      title,
      message,
      buttons.map((button, index) => ({
        ...button,
        onPress: () => {
          if (finish(button.style === 'cancel' ? null : index))
            return button.onPress?.();
        },
      })),
      {
        ...options,
        onDismiss: () => {
          if (finish(null)) return options?.onDismiss?.();
        },
      },
    );
  });
}

export async function notify(title: string, message?: string): Promise<void> {
  // An unnamed button keeps the system default label on both platforms.
  await showDialog({ title, message }, [{}]);
}

export async function confirm({
  destructive = false,
  cancel,
  accept,
  ...dialog
}: Dialog & {
  destructive?: boolean;
  cancel: DialogAction;
  accept: DialogAction & { style?: 'default' };
}): Promise<boolean> {
  return (
    (await showDialog(dialog, [
      { ...cancel, style: 'cancel' },
      destructive ? { ...accept, style: 'destructive' } : accept,
    ])) === 1
  );
}

/** Returns the index in the original button order, or null when cancelled. */
export function choose({
  buttons,
  ...dialog
}: Dialog & { buttons: readonly DialogButton[] }): Promise<number | null> {
  return showDialog(dialog, buttons);
}
