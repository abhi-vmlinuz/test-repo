import type { HTMLAttributes } from 'react';
import Icon from '@/components/Icon';

/**
 * Material Symbols replacements for the lucide icons this app still imports.
 *
 * Same idea as `M3eCompat`: keep the existing JSX API (`<Search className="..." />`)
 * while the glyph comes from the M3E icon set (Material Symbols, the font
 * `m3e-icon` falls back to). Import from here instead of `lucide-react`.
 */

type MaterialIconProps = HTMLAttributes<HTMLSpanElement> & {
    size?: number | string;
    strokeWidth?: number;
    color?: string;
    fill?: string;
};

/** lucide name -> Material Symbols ligature */
const ICONS: Record<string, string> = {
    Activity: 'monitor_heart',
    AlertCircle: 'error',
    AlertTriangle: 'warning',
    ArrowLeft: 'arrow_back',
    ArrowRight: 'arrow_forward',
    Ban: 'block',
    BarChart3: 'bar_chart',
    Bell: 'notifications',
    Biohazard: 'dangerous',
    Box: 'inventory_2',
    Boxes: 'category',
    Bug: 'bug_report',
    Calculator: 'calculate',
    Calendar: 'calendar_month',
    Check: 'check',
    CheckCircle: 'check_circle',
    CheckCircle2: 'check_circle',
    ChevronDown: 'expand_more',
    ChevronLeft: 'chevron_left',
    ChevronRight: 'chevron_right',
    ChevronUp: 'expand_less',
    Clock: 'schedule',
    Cloud: 'cloud',
    Code2: 'code',
    Command: 'keyboard_command_key',
    Container: 'deployed_code',
    Copy: 'content_copy',
    Cpu: 'memory',
    CreditCard: 'credit_card',
    Crown: 'workspace_premium',
    Database: 'database',
    DollarSign: 'attach_money',
    Download: 'download',
    Edit2: 'edit',
    ExternalLink: 'open_in_new',
    Eye: 'visibility',
    EyeOff: 'visibility_off',
    FileCode: 'code_blocks',
    FileText: 'description',
    Flag: 'flag',
    FlaskConical: 'science',
    FolderOpen: 'folder_open',
    Gamepad2: 'sports_esports',
    Gauge: 'speed',
    GitBranch: 'account_tree',
    Github: 'code',
    Globe: 'language',
    HardDrive: 'hard_drive',
    Hash: 'tag',
    HelpCircle: 'help',
    Key: 'key',
    Layers: 'layers',
    Lightbulb: 'lightbulb',
    Link2: 'link',
    Linkedin: 'work',
    Loader2: 'progress_activity',
    Lock: 'lock',
    Mail: 'mail',
    MapPin: 'location_on',
    Maximize2: 'open_in_full',
    Megaphone: 'campaign',
    Menu: 'menu',
    MessageCircle: 'chat_bubble',
    MessageSquare: 'chat_bubble',
    Minimize2: 'close_fullscreen',
    MonitorDot: 'monitor',
    Network: 'lan',
    Package: 'package_2',
    Paperclip: 'attach_file',
    Pause: 'pause',
    Pencil: 'edit',
    Play: 'play_arrow',
    Plus: 'add',
    Radio: 'sensors',
    RefreshCw: 'refresh',
    RotateCcw: 'restart_alt',
    Save: 'save',
    Search: 'search',
    Send: 'send',
    Server: 'dns',
    ServerCog: 'admin_panel_settings',
    Settings: 'settings',
    Share2: 'share',
    Shield: 'shield',
    ShieldAlert: 'gpp_maybe',
    ShieldCheck: 'verified_user',
    Skull: 'dangerous',
    Sparkles: 'auto_awesome',
    Square: 'stop',
    Star: 'star',
    Terminal: 'terminal',
    ToggleLeft: 'toggle_off',
    ToggleRight: 'toggle_on',
    Trash2: 'delete',
    TrendingDown: 'trending_down',
    TrendingUp: 'trending_up',
    Trophy: 'emoji_events',
    Twitter: 'alternate_email',
    Upload: 'upload',
    User: 'person',
    UserCog: 'manage_accounts',
    Users: 'group',
    Wifi: 'wifi',
    X: 'close',
    XCircle: 'cancel',
    Zap: 'bolt',
};

/** w-5 h-5 -> 20px, w-3.5 -> 14px; the glyph tracks the box the caller asked for. */
const sizeFromClass = (className: string) => {
    const match = className.match(/\b[wh]-(\d+(?:\.\d+)?)\b/);
    return match ? parseFloat(match[1]) * 4 : undefined;
};

const makeIcon = (lucideName: string) => {
    const Component = ({ size, strokeWidth, color, fill, className = '', ...rest }: MaterialIconProps) => (
        <Icon
            name={ICONS[lucideName] ?? lucideName}
            size={size !== undefined ? Number(size) : sizeFromClass(className)}
            className={className}
            {...rest}
        />
    );
    Component.displayName = lucideName;
    return Component;
};

export const Activity = makeIcon('Activity');
export const AlertCircle = makeIcon('AlertCircle');
export const AlertTriangle = makeIcon('AlertTriangle');
export const ArrowLeft = makeIcon('ArrowLeft');
export const ArrowRight = makeIcon('ArrowRight');
export const Ban = makeIcon('Ban');
export const BarChart3 = makeIcon('BarChart3');
export const Bell = makeIcon('Bell');
export const Biohazard = makeIcon('Biohazard');
export const Box = makeIcon('Box');
export const Boxes = makeIcon('Boxes');
export const Bug = makeIcon('Bug');
export const Calculator = makeIcon('Calculator');
export const Calendar = makeIcon('Calendar');
export const Check = makeIcon('Check');
export const CheckCircle = makeIcon('CheckCircle');
export const CheckCircle2 = makeIcon('CheckCircle2');
export const ChevronDown = makeIcon('ChevronDown');
export const ChevronLeft = makeIcon('ChevronLeft');
export const ChevronRight = makeIcon('ChevronRight');
export const ChevronUp = makeIcon('ChevronUp');
export const Clock = makeIcon('Clock');
export const Cloud = makeIcon('Cloud');
export const Code2 = makeIcon('Code2');
export const Command = makeIcon('Command');
export const Container = makeIcon('Container');
export const Copy = makeIcon('Copy');
export const Cpu = makeIcon('Cpu');
export const CreditCard = makeIcon('CreditCard');
export const Crown = makeIcon('Crown');
export const Database = makeIcon('Database');
export const DollarSign = makeIcon('DollarSign');
export const Download = makeIcon('Download');
export const Edit2 = makeIcon('Edit2');
export const ExternalLink = makeIcon('ExternalLink');
export const Eye = makeIcon('Eye');
export const EyeOff = makeIcon('EyeOff');
export const FileCode = makeIcon('FileCode');
export const FileText = makeIcon('FileText');
export const Flag = makeIcon('Flag');
export const FlaskConical = makeIcon('FlaskConical');
export const FolderOpen = makeIcon('FolderOpen');
export const Gamepad2 = makeIcon('Gamepad2');
export const Gauge = makeIcon('Gauge');
export const GitBranch = makeIcon('GitBranch');
export const Github = makeIcon('Github');
export const Globe = makeIcon('Globe');
export const HardDrive = makeIcon('HardDrive');
export const Hash = makeIcon('Hash');
export const HelpCircle = makeIcon('HelpCircle');
export const Key = makeIcon('Key');
export const Layers = makeIcon('Layers');
export const Lightbulb = makeIcon('Lightbulb');
export const Link2 = makeIcon('Link2');
export const Linkedin = makeIcon('Linkedin');
export const Loader2 = makeIcon('Loader2');
export const Lock = makeIcon('Lock');
export const Mail = makeIcon('Mail');
export const MapPin = makeIcon('MapPin');
export const Maximize2 = makeIcon('Maximize2');
export const Megaphone = makeIcon('Megaphone');
export const Menu = makeIcon('Menu');
export const MessageCircle = makeIcon('MessageCircle');
export const MessageSquare = makeIcon('MessageSquare');
export const Minimize2 = makeIcon('Minimize2');
export const MonitorDot = makeIcon('MonitorDot');
export const Network = makeIcon('Network');
export const Package = makeIcon('Package');
export const Paperclip = makeIcon('Paperclip');
export const Pause = makeIcon('Pause');
export const Pencil = makeIcon('Pencil');
export const Play = makeIcon('Play');
export const Plus = makeIcon('Plus');
export const Radio = makeIcon('Radio');
export const RefreshCw = makeIcon('RefreshCw');
export const RotateCcw = makeIcon('RotateCcw');
export const Save = makeIcon('Save');
export const Search = makeIcon('Search');
export const Send = makeIcon('Send');
export const Server = makeIcon('Server');
export const ServerCog = makeIcon('ServerCog');
export const Settings = makeIcon('Settings');
export const Share2 = makeIcon('Share2');
export const Shield = makeIcon('Shield');
export const ShieldAlert = makeIcon('ShieldAlert');
export const ShieldCheck = makeIcon('ShieldCheck');
export const Skull = makeIcon('Skull');
export const Sparkles = makeIcon('Sparkles');
export const Square = makeIcon('Square');
export const Star = makeIcon('Star');
export const Terminal = makeIcon('Terminal');
export const ToggleLeft = makeIcon('ToggleLeft');
export const ToggleRight = makeIcon('ToggleRight');
export const Trash2 = makeIcon('Trash2');
export const TrendingDown = makeIcon('TrendingDown');
export const TrendingUp = makeIcon('TrendingUp');
export const Trophy = makeIcon('Trophy');
export const Twitter = makeIcon('Twitter');
export const Upload = makeIcon('Upload');
export const User = makeIcon('User');
export const UserCog = makeIcon('UserCog');
export const Users = makeIcon('Users');
export const Wifi = makeIcon('Wifi');
export const X = makeIcon('X');
export const XCircle = makeIcon('XCircle');
export const Zap = makeIcon('Zap');
