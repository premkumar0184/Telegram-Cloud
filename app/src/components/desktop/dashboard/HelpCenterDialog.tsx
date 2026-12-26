import { useTranslation } from 'react-i18next';
import { BookOpen, ExternalLink, X } from 'lucide-react';
import { open } from '@tauri-apps/plugin-shell';
import {
  Button,
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  IconButton,
} from '../../ui';

const topics = [
  { questionKey: 'help_topics.storage_question', answerKey: 'help_topics.storage_answer' },
  { questionKey: 'help_topics.limits_question', answerKey: 'help_topics.limits_answer' },
  { questionKey: 'help_topics.protection_question', answerKey: 'help_topics.protection_answer' },
  { questionKey: 'help_topics.sharing_question', answerKey: 'help_topics.sharing_answer' },
  { questionKey: 'help_topics.guest_question', answerKey: 'help_topics.guest_answer' },
];

export function HelpCenterDialog({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  return (
    <Dialog open onOpenChange={(openState) => { if (!openState) onClose(); }}>
      <DialogContent
        zIndexClassName="z-[270]"
        className="flex max-h-[85vh] max-w-[620px] flex-col overflow-hidden !p-0"
      >
        <div className="flex items-center justify-between gap-3 border-b border-app-border-subtle px-5 py-4">
          <DialogHeader className="min-w-0 flex-1">
            <DialogTitle id="help-center-title" className="flex items-center gap-2">
              <BookOpen className="h-5 w-5 shrink-0 text-app-accent-text" aria-hidden="true" />
              <span>{t('ui_copy.help_faq')}</span>
            </DialogTitle>
          </DialogHeader>
          <IconButton label={t('ui_copy.close_help')} onClick={onClose}>
            <X className="h-4 w-4" aria-hidden="true" />
          </IconButton>
        </div>
        <div className="custom-scrollbar min-h-0 flex-1 space-y-3 overflow-y-auto p-5">
          {topics.map(({ questionKey, answerKey }, index) => (
            <details key={questionKey} open={index === 0} className="quiet-surface group p-4">
              <summary className="cursor-pointer text-sm font-medium text-app-text">{t(questionKey)}</summary>
              <p className="mt-3 text-xs leading-6 text-app-text-secondary">{t(answerKey)}</p>
            </details>
          ))}
        </div>
        <div className="flex items-center justify-between gap-3 border-t border-app-border-subtle px-5 py-4">
          <span className="text-xs text-app-text-secondary">{t('help_topics.more')}</span>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => void open('https://github.com/caamer20/Telegram-Drive/issues').catch(() => {})}
            trailingIcon={<ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />}
            className="text-app-accent-text"
          >
            {t('help_topics.support')}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
