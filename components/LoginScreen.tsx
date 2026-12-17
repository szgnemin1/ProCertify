/* Copyright (c) 2026 Mehmet Emin Sezgin (szgn_emin) <m.e.sezgin04@gmail.com>. Lisans: PolyForm Noncommercial 1.0.0 — Kaynak kod açıktır; yazılı izin olmadan satılamaz, ticari amaçla kullanılamaz veya ücretli bir sisteme dahil edilemez. */
import React, { useState } from 'react';
import { AuthSession } from '../types';
import { Lock, KeyRound, Eye, EyeOff, ArrowLeft, Smartphone, FileBadge } from 'lucide-react';

interface LoginScreenProps {
  getApiUrl: (ep: string) => string;
  onLoginSuccess: (session: AuthSession) => void;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({ getApiUrl, onLoginSuccess }) => {
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // WhatsApp OTP step state
  const [otpStep, setOtpStep] = useState(false);
  const [otpToken, setOtpToken] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [maskedPhone, setMaskedPhone] = useState('');
  const [matchedSpecialistName, setMatchedSpecialistName] = useState('');

  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!password.trim()) {
      setError('Lütfen şifrenizi girin.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch(getApiUrl('/api/login'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      });
      const data = await res.json().catch(() => ({}));

      if (!res.ok || !data.success) {
        setError(data.error || 'Hatalı şifre.');
        return;
      }

      if (data.otpRequired && data.otpToken) {
        setOtpToken(data.otpToken);
        setMaskedPhone(data.maskedPhone || '');
        setMatchedSpecialistName(data.specialistName || '');
        setOtpCode('');
        setOtpStep(true);
        return;
      }

      if (data.token && data.user) {
        onLoginSuccess({
          role: data.user.role,
          name: data.user.name,
          token: data.token,
        });
      }
    } catch (_) {
      setError('Sunucuya bağlanılamadı.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!otpCode.trim()) {
      setError('Lütfen WhatsApp onay kodunu girin.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch(getApiUrl('/api/login/verify-otp'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ otpToken, code: otpCode.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        setError(data.error || 'Onay kodu hatalı.');
        return;
      }
      if (data.token && data.user) {
        onLoginSuccess({
          role: data.user.role,
          name: data.user.name,
          token: data.token,
        });
      }
    } catch (_) {
      setError('Doğrulama sırasında sunucu hatası oluştu.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen w-full bg-slate-950 flex items-center justify-center p-4 relative overflow-hidden">
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-amber-900/20 via-slate-950 to-slate-950 pointer-events-none" />

      <div className="relative z-10 w-full max-w-md bg-slate-900/95 border border-slate-800 rounded-2xl shadow-2xl overflow-hidden backdrop-blur-xl">
        {/* Header */}
        <div className="p-7 pb-5 border-b border-slate-800 bg-gradient-to-br from-slate-900 to-slate-950 text-center">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-gradient-to-br from-amber-500 to-amber-700 flex items-center justify-center shadow-lg shadow-amber-900/40 mb-3">
            <FileBadge className="text-white" size={28} />
          </div>
          <h1 className="text-xl font-bold text-white tracking-tight">ProCertify Sertifika Portalı</h1>
          <p className="text-xs text-slate-400 mt-1">Sevk · Tetkik · Sertifika Entegre Sistemi</p>
        </div>

        <div className="p-6">
          {otpStep ? (
            <form onSubmit={handleVerifyOtp} className="space-y-4">
              <div className="flex items-center gap-3 p-3.5 rounded-xl bg-emerald-950/40 border border-emerald-500/30">
                <div className="p-2 bg-emerald-500/20 rounded-lg text-emerald-400 shrink-0">
                  <Smartphone size={20} />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-bold text-emerald-300">WhatsApp Onay Kodu Gönderildi</div>
                  <div className="text-[11px] text-slate-300 mt-0.5">
                    {matchedSpecialistName && <strong>{matchedSpecialistName}</strong>} ({maskedPhone}) numarasına gönderilen 6 haneli onay kodunu girin.
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">Onay Kodu</label>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  value={otpCode}
                  onChange={e => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="••••••"
                  autoFocus
                  className="w-full bg-slate-950 border border-slate-700 focus:border-emerald-500 rounded-xl px-4 py-3 text-center text-xl font-mono font-bold tracking-[0.4em] text-white outline-none"
                />
              </div>

              {error && (
                <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-300 font-medium">
                  {error}
                </div>
              )}

              <div className="flex gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => { setOtpStep(false); setOtpCode(''); setError(''); }}
                  className="px-4 py-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold flex items-center gap-1.5"
                >
                  <ArrowLeft size={14} /> Geri
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="flex-1 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-sm font-bold shadow-lg shadow-emerald-900/30 transition"
                >
                  {submitting ? 'Doğrulanıyor...' : 'Onayla ve Giriş Yap'}
                </button>
              </div>
            </form>
          ) : (
            <form onSubmit={handleLoginSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">Giriş Şifresi</label>
                <div className="relative">
                  <KeyRound size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={e => setPassword(e.target.value)}
                    placeholder="Şifrenizi girin..."
                    autoFocus
                    className="w-full bg-slate-950 border border-slate-700 focus:border-amber-500 rounded-xl pl-10 pr-11 py-3.5 text-sm text-white outline-none shadow-inner"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200 p-1"
                  >
                    {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
                <p className="text-[11px] text-slate-500 mt-2">
                  Tanımlı telefon numaranız varsa şifre sonrası WhatsApp üzerinden onay kodu gönderilir.
                </p>
              </div>

              {error && (
                <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-300 font-medium">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-3.5 rounded-xl font-bold text-sm text-white bg-amber-600 hover:bg-amber-500 disabled:opacity-50 shadow-lg shadow-amber-900/30 transition flex items-center justify-center gap-2"
              >
                <Lock size={15} />
                <span>{submitting ? 'Kontrol ediliyor...' : 'Giriş Yap'}</span>
              </button>
            </form>
          )}
          <div className="mt-6 pt-4 border-t border-slate-800/80 text-center text-[10px] text-slate-500">
            © 2026 Mehmet Emin Sezgin · PolyForm Noncommercial 1.0.0
          </div>
        </div>
      </div>
    </div>
  );
};
