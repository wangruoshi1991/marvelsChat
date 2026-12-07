import React, { useState } from 'react';
import { ChatScreen } from '../src/features/messages/MessagesScreen';
import { ThreadSettingsSheet } from '../src/features/messages/ThreadSettingsSheet';

export function ChatScreenWithSettings(
  props: React.ComponentProps<typeof ChatScreen>,
) {
  const [open, setOpen] = useState(false);
  return (
    <ChatScreen
      {...props}
      threadSettingsOpen={open}
      onOpenThreadSettings={() => setOpen(true)}
      onCloseThreadSettings={() => setOpen(false)}
      renderThreadSettings={settings => <ThreadSettingsSheet {...settings} />}
    />
  );
}
