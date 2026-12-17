import {
  FileText,
  Images,
  ListFilter,
  Settings,
  ShieldCheck,
  Send,
  Users,
  Wallet,
} from 'lucide-react-native';
import type { UIPreferences } from '../../models/uiPreferences';
import { isUIModuleVisible, orderedUIModules } from '../ui';

const tools = [
  { key: 'albums', label: ['相册', 'Albums'], icon: Images, symbol: '▧' },
  { key: 'files', label: ['文件', 'Files'], icon: FileText, symbol: '▤' },
  { key: 'relationships', label: ['关系', 'People'], icon: Users, symbol: '♧' },
  { key: 'assets', label: ['资产', 'Assets'], icon: Wallet, symbol: '◈' },
  {
    key: 'information',
    label: ['信息海', 'Inbox'],
    icon: ListFilter,
    symbol: '≋',
  },
  {
    key: 'permissions',
    label: ['权限', 'Permissions'],
    icon: ShieldCheck,
    symbol: '⚿',
  },
  { key: 'publish', label: ['发布', 'Publish'], icon: Send, symbol: null },
  {
    key: 'settings',
    label: ['设置', 'Settings'],
    icon: Settings,
    symbol: null,
  },
] as const;
export type SecondFloorTool = (typeof tools)[number]['key'];

export function visibleSecondFloorTools(
  preferences: UIPreferences | undefined,
) {
  const available = tools.filter(tool =>
    isUIModuleVisible(preferences, 'secondFloor', tool.key),
  );
  const order = orderedUIModules(
    preferences,
    'secondFloor',
    available.map(tool => tool.key),
  );
  return order
    .map(key => available.find(tool => tool.key === key))
    .filter((tool): tool is (typeof tools)[number] => Boolean(tool));
}
