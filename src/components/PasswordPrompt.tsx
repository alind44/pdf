import { useState, type FormEvent } from 'react';
import { Lock } from 'lucide-react';

interface PasswordPromptProps {
  fileName: string;
  wrongPassword: boolean;
  onSubmit: (password: string) => void;
  onCancel: () => void;
}

export function PasswordPrompt({
  fileName,
  wrongPassword,
  onSubmit,
  onCancel,
}: PasswordPromptProps) {
  const [password, setPassword] = useState('');

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (password.trim().length === 0) return;
    onSubmit(password);
  };

  return (
    <main className="max-w-md mx-auto px-4 sm:px-6 pt-20 pb-24">
      <div className="bg-white rounded-2xl border border-slate-200/90 p-8">
        <div className="w-12 h-12 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center">
          <Lock className="w-6 h-6" aria-hidden="true" />
        </div>

        <h2 className="mt-5 text-lg font-semibold text-slate-900">
          این فایل PDF رمزگذاری شده است
        </h2>
        <p className="mt-2 text-sm text-slate-600 leading-relaxed">
          برای استخراج متن فایل <span className="font-medium text-slate-800" dir="auto">{fileName}</span>، رمز عبور آن را وارد کنید.
        </p>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div>
            <label htmlFor="pdf-password" className="block text-sm font-medium text-slate-700 mb-1.5">
              رمز عبور فایل
            </label>
            <input
              id="pdf-password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoFocus
              dir="ltr"
              placeholder="••••••••"
              className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600 transition-colors"
            />
            {wrongPassword && (
              <p className="mt-2 text-xs text-red-600 font-medium">
                رمز عبور واردشده نادرست است. لطفاً دوباره تلاش کنید.
              </p>
            )}
          </div>

          <div className="flex items-center gap-3 pt-1">
            <button
              type="submit"
              disabled={password.trim().length === 0}
              className="flex-1 px-4 py-2.5 bg-blue-700 hover:bg-blue-800 disabled:bg-slate-300 disabled:cursor-not-allowed text-white text-sm font-medium rounded-lg transition-colors min-h-[42px] cursor-pointer"
            >
              بازگشایی و استخراج
            </button>
            <button
              type="button"
              onClick={onCancel}
              className="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-sm font-medium rounded-lg transition-colors min-h-[42px] cursor-pointer"
            >
              انصراف
            </button>
          </div>
        </form>
      </div>
    </main>
  );
}
