import { Component, type ReactNode } from 'react';
import {useTranslation} from 'react-i18next';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import { reportCrash } from '../../services/crashTelemetry';

interface Props {
    children: ReactNode;
}

interface State {
    hasError: boolean;
    error: Error | null;
}

export class ErrorBoundary extends Component<Props, State> {
    constructor(props: Props) {
        super(props);
        this.state = { hasError: false, error: null };
    }

    static getDerivedStateFromError(error: Error): State {
        return { hasError: true, error };
    }

    componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
        console.error('ErrorBoundary caught an error:', error, errorInfo);
        sessionStorage.setItem('telegram-drive-recovered-session', 'true');
        reportCrash(error, 'react');
    }

    handleReload = () => {
        window.location.reload();
    };

    render() {
        if (this.state.hasError) {
            return <RecoveryScreen error={this.state.error} onReload={this.handleReload} />;
        }

        return this.props.children;
    }
}

/** The fallback remains reactive after the protected subtree has failed. */
function RecoveryScreen({error,onReload}:{error:Error|null;onReload:()=>void}) {
    const {t} = useTranslation();
    return (
                <div className="h-screen w-screen flex items-center justify-center bg-app-canvas p-8">
                    <div className="max-w-md w-full bg-app-surface border border-app-border rounded-2xl p-8 text-center shadow-2xl">
                        <div className="w-16 h-16 mx-auto mb-6 rounded-full bg-app-danger/10 flex items-center justify-center">
                            <AlertTriangle className="w-8 h-8 text-app-danger" aria-hidden="true" />
                        </div>
                        <h1 className="text-xl font-semibold text-app-text mb-2">{t('runtime.error_title')}</h1>
                        <p className="text-app-text-secondary text-sm mb-6">
                            {t('runtime.error_description')}
                        </p>

                        {error && (
                            <details className="mb-6 text-left">
                                <summary className="text-xs text-app-text-secondary cursor-pointer hover:text-app-text transition-colors">
                                    {t('runtime.error_details')}
                                </summary>
                                <pre
                                    tabIndex={0}
                                    role="region"
                                    aria-label={t('runtime.error_details')}
                                    className="mt-2 max-h-32 overflow-auto rounded-lg border border-app-border-subtle bg-app-canvas p-3 text-xs text-app-danger focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-app-accent"
                                >
                                    {error.message}
                                </pre>
                            </details>
                        )}

                        <button
                            type="button"
                            onClick={onReload}
                            className="inline-flex items-center gap-2 px-6 py-3 bg-app-accent text-app-accent-contrast font-medium rounded-lg hover:bg-app-accent-hover transition-colors"
                        >
                            <RefreshCw className="w-4 h-4" aria-hidden="true" />
                            {t('runtime.error_recover')}
                        </button>
                    </div>
                </div>
            );
}
