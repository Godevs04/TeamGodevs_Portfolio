import { Cpu } from 'lucide-react';
import { IOT_HARDWARE_NOTICE } from './data';
import { cn } from '@/lib/utils';

type IotHardwareNoticeProps = {
  variant?: 'full' | 'compact';
  className?: string;
};

const IotHardwareNotice = ({ variant = 'full', className }: IotHardwareNoticeProps) => (
  <div
    role="note"
    className={cn(
      'rounded-2xl border border-amber-500/35 bg-gradient-to-br from-amber-500/12 via-amber-500/5 to-transparent',
      variant === 'compact' ? 'p-3.5' : 'p-4 sm:p-5',
      className
    )}
  >
    <p className="flex items-start gap-2 text-sm font-semibold text-amber-950 dark:text-amber-100">
      <Cpu className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" aria-hidden />
      <span>{IOT_HARDWARE_NOTICE.title}</span>
    </p>
    <p className="mt-2 text-sm leading-relaxed text-amber-950/85 dark:text-amber-100/90">
      {IOT_HARDWARE_NOTICE.summary}
    </p>
    {variant === 'full' && (
      <ul className="mt-3 space-y-1.5 text-sm text-amber-950/80 dark:text-amber-100/85">
        {IOT_HARDWARE_NOTICE.points.map((point) => (
          <li key={point} className="flex gap-2">
            <span className="text-amber-600 dark:text-amber-400" aria-hidden>
              •
            </span>
            <span>{point}</span>
          </li>
        ))}
      </ul>
    )}
  </div>
);

export default IotHardwareNotice;