import { useTranslation } from 'react-i18next';
import { useRef, useState } from 'react';
import { ArrowRight, FolderLock, HardDrive, ShieldCheck, X } from 'lucide-react';
import {
  Button,
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  IconButton,
  Progress,
} from '../../ui';

const introductionSteps = [
  { id: 'drive', icon: HardDrive, titleKey: 'drive_intro.drive_title', bodyKey: 'drive_intro.drive_body' },
  { id: 'folders', icon: FolderLock, titleKey: 'drive_intro.folders_title', bodyKey: 'drive_intro.folders_body' },
  { id: 'protection', icon: ShieldCheck, titleKey: 'drive_intro.protection_title', bodyKey: 'drive_intro.protection_body' },
];

interface DriveConceptTourProps {
  onFinish: () => void;
  onOpenHelp: () => void;
}

export function DriveConceptTour({ onFinish, onOpenHelp }: DriveConceptTourProps) {
  const { t } = useTranslation();
  const [index, setIndex] = useState(0);
  const openingHelpRef = useRef(false);
  const steps = introductionSteps;
  const step = steps[index];
  const Icon = step.icon;
  const isLastStep = index === steps.length - 1;

  return (
    <Dialog open disablePointerDismissal onOpenChange={(open) => { if (!open) onFinish(); }}>
      <DialogContent
        zIndexClassName="z-[260]"
        finalFocus={() => (openingHelpRef.current ? false : true)}
        className="flex max-h-[85vh] max-w-[500px] flex-col overflow-hidden !p-0"
      >
        <div className="flex items-center justify-between gap-3 border-b border-app-border-subtle px-5 py-4">
          <span className="text-xs font-semibold uppercase tracking-wider text-app-accent-text">
            {t('drive_intro.progress', { current: index + 1, total: steps.length })}
          </span>
          <IconButton label={t('drive_intro.skip')} onClick={onFinish}>
            <X className="h-4 w-4" aria-hidden="true" />
          </IconButton>
        </div>
        <div className="custom-scrollbar min-h-0 flex-1 overflow-y-auto p-6 text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-container bg-app-selected text-app-accent-text">
            <Icon className="h-7 w-7" aria-hidden="true" />
          </div>
          <DialogHeader className="mt-5 text-center">
            <DialogTitle id="drive-tour-title" className="text-xl font-semibold">
              {t(step.titleKey)}
            </DialogTitle>
          </DialogHeader>
          <p className="mx-auto mt-3 max-w-md text-sm leading-6 text-app-text-secondary">{t(step.bodyKey)}</p>
          <Progress
            value={Math.round(((index + 1) / steps.length) * 100)}
            label={t('drive_intro.progress_label')}
            className="mx-auto mt-6 max-w-48"
          />
        </div>
        <div className="flex items-center justify-between gap-3 border-t border-app-border-subtle px-5 py-4">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => { openingHelpRef.current = true; onOpenHelp(); }}
          >
            {t('drive_intro.help')}
          </Button>
          <Button
            variant="primary"
            size="lg"
            onClick={() => (isLastStep ? onFinish() : setIndex(value => value + 1))}
            trailingIcon={<ArrowRight className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />}
            className="font-semibold"
          >
            {isLastStep ? t('ui_copy.finish') : t('workspace.next')}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
