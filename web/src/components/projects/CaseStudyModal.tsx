import { ExternalLink, Lightbulb, Target } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import LazyImage from '@/components/ui/lazy-image';
import { Button } from '@/components/ui/button';
import { CLARITY_EVENTS, trackClarityEvent } from '@/lib/clarity';
import { useLocalePricing } from '@/hooks/use-locale-pricing';
import { resolveMetricDisplayValue } from '@/lib/pricing';
import { scrollToSection } from '@/lib/scroll';
import { cn } from '@/lib/utils';
import { caseStudyOwnerLabel, type CaseStudy } from './caseStudies';

type CaseStudyModalProps = {
  study: CaseStudy | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

const CaseStudyModal = ({ study, open, onOpenChange }: CaseStudyModalProps) => {
  const { currencySymbol } = useLocalePricing();

  if (!study) return null;

  const openLive = () => {
    trackClarityEvent(CLARITY_EVENTS.PROJECT_CLICK, {
      project_id: study.id,
      action: study.website ? 'live_modal' : 'contact_modal',
    });
    if (study.website) {
      window.open(study.website, '_blank', 'noopener,noreferrer');
    } else {
      onOpenChange(false);
      scrollToSection('contact');
    }
  };

  const containShot = study.imageConfig?.fit === 'contain';

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className={cn(
          'project-modal-content flex max-h-[92vh] w-[calc(100%-2rem)] max-w-3xl flex-col gap-0 overflow-hidden border-0 p-0 sm:rounded-[28px]',
          'bg-white dark:bg-[#0a1018]'
        )}
      >
        <div
          className={cn(
            'project-modal-hero relative h-[200px] w-full shrink-0 overflow-hidden sm:h-[240px]',
            containShot && 'bg-[#0b1416]'
          )}
        >
          <LazyImage
            src={study.image}
            alt={study.imageAlt || `${study.title} preview`}
            className="absolute inset-0 h-full w-full"
            style={{
              objectFit: containShot ? 'contain' : 'cover',
              objectPosition: containShot ? 'center center' : 'center top',
            }}
          />
          <div
            className={cn(
              'pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-white to-transparent dark:from-[#0a1018]',
              containShot && 'opacity-40'
            )}
            aria-hidden
          />
          <span className="project-category-badge absolute left-4 top-4 max-w-[min(70%,18rem)] truncate rounded-full px-3 py-1 text-[11px] font-medium tracking-wide">
            {study.category}
          </span>
        </div>

        <div className="min-h-0 flex-1 space-y-6 overflow-y-auto bg-white p-6 dark:bg-[#0a1018] sm:space-y-7 sm:p-8">
          <DialogHeader className="space-y-2.5 text-left">
            <DialogTitle className="text-2xl font-bold tracking-tight text-gray-900 dark:text-white sm:text-3xl">
              {study.title}
            </DialogTitle>
            <DialogDescription className="text-base leading-relaxed text-gray-600 dark:text-gray-400">
              {study.shortDescription}
            </DialogDescription>
            <p className="text-sm text-gray-500 dark:text-gray-500">{caseStudyOwnerLabel(study)}</p>
          </DialogHeader>

          <div className="grid items-stretch gap-3 sm:grid-cols-2 sm:gap-4">
            <div className="project-modal-insight--problem flex h-full flex-col rounded-2xl p-4 sm:p-5">
              <div className="mb-2.5 flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.2em] text-red-500/90 dark:text-red-400/90">
                <Target className="h-4 w-4 shrink-0" aria-hidden />
                Challenge
              </div>
              <p className="text-sm leading-relaxed text-gray-700 dark:text-gray-300">{study.problem}</p>
            </div>
            <div className="project-modal-insight--solution flex h-full flex-col rounded-2xl p-4 sm:p-5">
              <div className="mb-2.5 flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.2em] text-emerald-600/90 dark:text-emerald-400/90">
                <Lightbulb className="h-4 w-4 shrink-0" aria-hidden />
                Solution
              </div>
              <p className="text-sm leading-relaxed text-gray-700 dark:text-gray-300">{study.solution}</p>
            </div>
          </div>

          <div>
            <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.2em] text-gray-500 dark:text-gray-500">
              Impact
            </p>
            <div className="grid grid-cols-3 gap-2 sm:gap-3">
              {study.results.slice(0, 3).map((m) => (
                <div
                  key={m.label}
                  className="project-metric-cell flex min-h-[4.75rem] flex-col items-center justify-center rounded-2xl px-2 py-3 text-center"
                >
                  <p className="text-lg font-semibold leading-tight text-green-600 dark:text-emerald-400 sm:text-xl">
                    {resolveMetricDisplayValue(m.value, currencySymbol)}
                  </p>
                  <p className="mt-1 text-[11px] leading-snug text-gray-500 dark:text-gray-400">{m.label}</p>
                </div>
              ))}
            </div>
          </div>

          <div>
            <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.2em] text-gray-500 dark:text-gray-500">
              Stack
            </p>
            <ul className="flex flex-wrap gap-2">
              {study.tags.map((tag) => (
                <li key={tag} className="project-tech-pill rounded-full px-3 py-1.5 text-xs">
                  {tag}
                </li>
              ))}
            </ul>
          </div>

          <div className="grid gap-3 border-t border-gray-200/80 pt-5 dark:border-white/10 sm:grid-cols-2">
            <Button
              className="project-btn-primary h-11 w-full rounded-2xl text-sm font-semibold"
              onClick={openLive}
            >
              {study.website ? 'Visit live product' : 'Request similar build'}
              <ExternalLink className="h-4 w-4" />
            </Button>
            <Button
              variant="outline"
              className="project-btn-secondary h-11 w-full rounded-2xl text-sm font-semibold"
              onClick={() => onOpenChange(false)}
            >
              Close
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default CaseStudyModal;
