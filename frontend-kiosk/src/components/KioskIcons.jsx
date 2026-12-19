// Adaptor terpusat pustaka ikon standar industri lucide-react untuk seluruh antarmuka terminal kiosk
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  ArrowLeftRight,
  Ban,
  Banknote,
  BellRing,
  Bike,
  CarFront,
  CheckCircle2,
  Clock,
  CloudCheck,
  Cpu,
  CreditCard,
  FileText,
  GripVertical,
  Hand,
  Headset,
  List,
  Loader2,
  Monitor,
  Network,
  Nfc,
  QrCode,
  Receipt,
  RefreshCw,
  ScanLine,
  Shuffle,
  SlidersHorizontal,
  Video,
  VideoOff,
  Wallet,
  X,
} from 'lucide-react';

// Pembungkus helper agar seluruh ikon kiosk konsisten memakai strokeWidth 1.85 dan aria-hidden aksesibel
function createKioskIcon(LucideIcon) {
  return function KioskIcon({ className = 'w-4 h-4', strokeWidth = 1.85, ...props }) {
    return (
      <LucideIcon
        className={className}
        strokeWidth={strokeWidth}
        aria-hidden="true"
        {...props}
      />
    );
  };
}

export const CarIcon = createKioskIcon(CarFront);
export const BikeIcon = createKioskIcon(Bike);
export const VideoIcon = createKioskIcon(Video);
export const VideoOffIcon = createKioskIcon(VideoOff);
export const ShuffleIcon = createKioskIcon(Shuffle);
export const QueueListIcon = createKioskIcon(List);
export const NetworkIcon = createKioskIcon(Network);
export const SwapIcon = createKioskIcon(ArrowLeftRight);
export const BanIcon = createKioskIcon(Ban);
export const AlertTriangleIcon = createKioskIcon(AlertTriangle);
export const AlertCircleIcon = createKioskIcon(AlertCircle);
export const PlateBadgeIcon = createKioskIcon(FileText);
export const RefreshIcon = createKioskIcon(RefreshCw);
export const LoaderIcon = createKioskIcon(Loader2);
export const CameraScanIcon = createKioskIcon(ScanLine);
export const CpuIcon = createKioskIcon(Cpu);
export const MonitorIcon = createKioskIcon(Monitor);
export const SlidersIcon = createKioskIcon(SlidersHorizontal);
export const GripVerticalIcon = createKioskIcon(GripVertical);
export const CheckCircleIcon = createKioskIcon(CheckCircle2);
export const WalletIcon = createKioskIcon(Wallet);
export const BellRingIcon = createKioskIcon(BellRing);
export const HeadsetIcon = createKioskIcon(Headset);
export const BanknoteIcon = createKioskIcon(Banknote);
export const ClockIcon = createKioskIcon(Clock);
export const ArrowLeftIcon = createKioskIcon(ArrowLeft);
export const XIcon = createKioskIcon(X);
export const QrCodeIcon = createKioskIcon(QrCode);
export const ContactlessIcon = createKioskIcon(Nfc);
export const CreditCardIcon = createKioskIcon(CreditCard);
export const ReceiptIcon = createKioskIcon(Receipt);
export const HandTapIcon = createKioskIcon(Hand);
export const CloudCheckIcon = createKioskIcon(CloudCheck);
