import {
  Activity, AlarmClock, AlertTriangle, Archive, ArrowDown, ArrowLeft, ArrowRight, ArrowUp, AudioLines, BarChart3, Bell, BookImage, BookMarked, BookOpen,
  Boxes, Brain, Briefcase, Calculator, Calendar, CalendarDays, Camera, Check, CheckCircle2, ChevronDown, ChevronLeft, ChevronRight,
  Circle, Clapperboard, Clock, Cloud, Code2, Compass, Copy, Cpu, Database, Download, Droplet, Dumbbell, ExternalLink, Eye, EyeOff,
  File, FileImage, FileSpreadsheet, FileText, Film, Filter, FlaskConical, Flag, FolderKanban, FolderOpen, FolderPlus, Footprints, Gamepad2, Gem,
  Github, Globe, GraduationCap, GripVertical, HardDrive, Headphones, Heart, Home, Hourglass, Image, Inbox, Info,
  Keyboard, Layers, LayoutDashboard, LayoutGrid, Library, Lightbulb, Link2, List, ListChecks, Lock, Mail, Map,
  MessageCircle, MessageSquare, Mic, MicOff, Microscope, Milestone, Minimize2, Monitor, Moon, MoreHorizontal, Music, Network, Waypoints,
  Newspaper, NotebookPen, Package, PanelLeftClose, PanelLeftOpen, PanelRightClose, PanelRightOpen, Pencil, PenLine,
  PiggyBank, Pin, PinOff, Play, Plus, Podcast, Radio, RefreshCw, RotateCcw, Search, Send, Server, Settings, Share2,
  Shield, Smartphone, Sparkles, Star, StarOff, Stethoscope, Sun, Sunrise, Tablet, Tag, Target, Terminal, Thermometer, Trash2, TrendingUp, Tv,
  Upload, User, Users, Volume2, Wallet, Wind, Wrench, X, Zap,
  type LucideIcon,
} from "lucide-react";

export const ICONS: Record<string, LucideIcon> = {
  Activity, AlarmClock, AlertTriangle, Archive, ArrowDown, ArrowLeft, ArrowRight, ArrowUp, AudioLines, BarChart3, Bell, BookImage, BookMarked, BookOpen,
  Boxes, Brain, Briefcase, Calculator, Calendar, CalendarDays, Camera, Check, CheckCircle2, ChevronDown, ChevronLeft, ChevronRight,
  Circle, Clapperboard, Clock, Cloud, Code2, Compass, Copy, Cpu, Database, Download, Droplet, Dumbbell, ExternalLink, Eye, EyeOff,
  File, FileImage, FileSpreadsheet, FileText, Film, Filter, FlaskConical, Flag, FolderKanban, FolderOpen, FolderPlus, Footprints, Gamepad2, Gem,
  Github, Globe, GraduationCap, GripVertical, HardDrive, Headphones, Heart, Home, Hourglass, Image, Inbox, Info,
  Keyboard, Layers, LayoutDashboard, LayoutGrid, Library, Lightbulb, Link2, List, ListChecks, Lock, Mail, Map,
  MessageCircle, MessageSquare, Mic, MicOff, Microscope, Milestone, Minimize2, Monitor, Moon, MoreHorizontal, Music, Network, Waypoints,
  Newspaper, NotebookPen, Package, PanelLeftClose, PanelLeftOpen, PanelRightClose, PanelRightOpen, Pencil, PenLine,
  PiggyBank, Pin, PinOff, Play, Plus, Podcast, Radio, RefreshCw, RotateCcw, Search, Send, Server, Settings, Share2,
  Shield, Smartphone, Sparkles, Star, StarOff, Stethoscope, Sun, Sunrise, Tablet, Tag, Target, Terminal, Thermometer, Trash2, TrendingUp, Tv,
  Upload, User, Users, Volume2, Wallet, Wind, Wrench, X, Zap,
};

/** Icons offered in the launcher's icon picker. */
export const PICKER_ICONS = [
  "Clapperboard", "Film", "Tv", "Music", "Headphones", "Podcast", "BookOpen", "BookImage", "Library", "Gamepad2",
  "Wallet", "PiggyBank", "CheckCircle2", "ListChecks", "FolderKanban", "CalendarDays", "Mail", "Inbox", "MessageCircle",
  "Gem", "NotebookPen", "PenLine", "Microscope", "GraduationCap", "FileText", "Database", "HardDrive", "Server", "Cloud",
  "Github", "Code2", "Terminal", "Globe", "Newspaper", "Camera", "Image", "Home", "Heart", "Shield", "Cpu", "Radio",
  "Package", "Wrench", "Zap", "Star", "Brain", "Network", "Layers",
];

interface Props {
  name: string;
  size?: number;
  className?: string;
  strokeWidth?: number;
  "aria-hidden"?: boolean;
}

/** Renders a lucide icon by name, an emoji, or an image URL. */
export function Icon({ name, size = 16, className, strokeWidth = 1.8 }: Props) {
  const Cmp = ICONS[name];
  if (Cmp) return <Cmp size={size} className={className} strokeWidth={strokeWidth} aria-hidden />;
  if (/^(https?:|data:|\/)/.test(name)) {
    return <img src={name} alt="" width={size} height={size} className={className} style={{ objectFit: "contain", borderRadius: 4 }} />;
  }
  if (/^[A-Z][A-Za-z0-9]+$/.test(name)) return <Circle size={size} className={className} aria-hidden />;
  if (name) return <span className={className} style={{ fontSize: size * 0.95, lineHeight: 1, width: size, textAlign: "center", display: "inline-block" }} aria-hidden>{name}</span>;
  return <Circle size={size} className={className} aria-hidden />;
}
