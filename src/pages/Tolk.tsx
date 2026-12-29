import React, { useEffect, useState } from 'react';
import { Shield } from 'lucide-react';
import { ChatTranslatorHelper } from '../components/ChatTranslatorHelper';
import { markDeviceAsAdmin } from '../lib/analytics';

export default function Tolk() {
  const [password, setPassword] = useState('');
  const [isAuthorized, setIsAuthorized] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window !== 'undefined' && localStorage.getItem('krabbels_admin_token') === 'GONDA1984') {
      setIsAuthorized(true);
    }
  }, []);

  const handleLogin = (e: React.FormEvent) => {
    e.preventDefault();
    if (password === 'GONDA1984') {
      markDeviceAsAdmin();
      setIsAuthorized(true);
      setError(null);
    } else {
      setError('Onjuist wachtwoord.');
    }
  };

  if (!isAuthorized) {
    return (
      <div className="min-h-[80vh] flex items-center justify-center bg-earth-dark px-6 pt-20">
        <div className="bg-earth-clay/10 p-8 rounded-2xl border border-white/10 w-full max-w-md shadow-2xl">
          <div className="flex justify-center mb-6">
            <div className="w-16 h-16 bg-earth-gold/20 rounded-full flex items-center justify-center text-earth-gold">
              <Shield className="w-8 h-8" />
            </div>
          </div>
          <h1 className="text-2xl font-serif text-white text-center mb-6">Spaanse Tolk Login</h1>
          <form onSubmit={handleLogin} className="space-y-4">
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Beheerwachtwoord"
              className="w-full bg-black/30 border border-white/10 rounded-lg px-4 py-3 text-white focus:outline-none focus:border-earth-gold"
              autoFocus
            />
            {error && <p className="text-xs text-red-400">{error}</p>}
            <button
              type="submit"
              className="w-full py-3 rounded-lg bg-earth-gold text-black font-bold hover:bg-amber-400 transition-colors cursor-pointer"
            >
              Open Tolk
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#0c0a09] text-earth-light pt-24 pb-20 px-4 sm:px-6">
      <div className="max-w-3xl mx-auto">
        <ChatTranslatorHelper />
      </div>
    </div>
  );
}
