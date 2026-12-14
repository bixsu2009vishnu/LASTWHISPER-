import React, { useEffect, useState } from 'react';
import { KeyRound, Shield, UserCheck } from 'lucide-react';
import type { PublicProfile } from '../../shared/types.ts';
import { api, setAuthToken } from '../services/api.ts';

interface AuthScreenProps {
  onAuthenticated: (profile: PublicProfile, token: string, recoveryCode?: string) => void;
}

export const AuthScreen: React.FC<AuthScreenProps> = ({ onAuthenticated }) => {
  const [tab, setTab] = useState<'login' | 'register' | 'recover' | 'owner_claim'>('login');
  const [bootstrap, setBootstrap] = useState<{ ownerClaimed: boolean; requiresEnvPasscode: boolean }>({
    ownerClaimed: true,
    requiresEnvPasscode: false,
  });
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [recoveryCode, setRecoveryCode] = useState('');
  const [passcode, setPasscode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    api
      .getBootstrapStatus()
      .then((res) => {
        setBootstrap(res);
      })
      .catch(() => {});
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      if (tab === 'login') {
        const res = await api.login({ username, password });
        setAuthToken(res.token);
        onAuthenticated(res.profile, res.token);
      } else if (tab === 'register') {
        const res = await api.register({ username, email: email || undefined, password });
        setAuthToken(res.token);
        onAuthenticated(res.profile, res.token, res.recoveryCode);
      } else if (tab === 'recover') {
        const res = await api.recoverAccount({ username, recoveryCode, newPassword: password });
        setAuthToken(res.token);
        onAuthenticated(res.profile, res.token, res.recoveryCode);
      } else if (tab === 'owner_claim') {
        const res = await api.claimOwner({ username, password, passcode: passcode || undefined });
        setAuthToken(res.token);
        onAuthenticated(res.profile, res.token, res.recoveryCode);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto grid grid-cols-1 md:grid-cols-2 gap-6 items-stretch pt-4">
      <div className="bg-[#181B1F] border border-[#2C3138] rounded-lg p-6 flex flex-col justify-between">
        <div>
          <p className="text-xs text-[#3FA36C] font-semibold tracking-wider uppercase">
            Server-Authenticated Survival Horror
          </p>
          <h1 className="font-display text-4xl font-bold text-[#E6E9EC] mt-2">
            Enter the Sector
          </h1>
          <p className="text-sm text-[#9AA1A9] mt-3 leading-relaxed">
            Teams of 2 to 6 human survivors face an independent AI hunter across five environments.
            Your progression, LW Coins, ranked standing, and inventory are verified on the server.
          </p>
        </div>

        <div className="mt-6 pt-5 border-t border-[#262B31] text-xs text-[#9AA1A9] space-y-2">
          <div className="flex items-center gap-2">
            <Shield className="w-4 h-4 text-[#3FA36C] shrink-0" />
            <span>Passwords hashed with scrypt; sessions expire automatically.</span>
          </div>
          <div className="flex items-center gap-2">
            <UserCheck className="w-4 h-4 text-[#3FA36C] shrink-0" />
            <span>Privacy by default: no location, contacts, or hidden mic activation.</span>
          </div>
        </div>
      </div>

      <div className="bg-[#181B1F] border border-[#2C3138] rounded-lg p-6">
        <div className="flex items-center gap-1 p-1 bg-[#111315] rounded-lg border border-[#262B31] mb-5 overflow-x-auto">
          <button
            type="button"
            onClick={() => {
              setTab('login');
              setError(null);
            }}
            className={`px-3 py-1.5 rounded text-xs font-medium whitespace-nowrap ${
              tab === 'login' ? 'bg-[#252A30] text-[#E6E9EC]' : 'text-[#9AA1A9]'
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('register');
              setError(null);
            }}
            className={`px-3 py-1.5 rounded text-xs font-medium whitespace-nowrap ${
              tab === 'register' ? 'bg-[#252A30] text-[#E6E9EC]' : 'text-[#9AA1A9]'
            }`}
          >
            Create Account
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('recover');
              setError(null);
            }}
            className={`px-3 py-1.5 rounded text-xs font-medium whitespace-nowrap ${
              tab === 'recover' ? 'bg-[#252A30] text-[#E6E9EC]' : 'text-[#9AA1A9]'
            }`}
          >
            Recover
          </button>
          {!bootstrap.ownerClaimed && (
            <button
              type="button"
              onClick={() => {
                setTab('owner_claim');
                setError(null);
              }}
              className={`px-3 py-1.5 rounded text-xs font-medium whitespace-nowrap ${
                tab === 'owner_claim' ? 'bg-[#2B7A4F] text-[#E6E9EC]' : 'text-[#6FE0A0]'
              }`}
            >
              Claim Owner
            </button>
          )}
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-[#CBD2D9] mb-1">
              Survivor Callsign
            </label>
            <input
              type="text"
              required
              minLength={3}
              maxLength={20}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="e.g. Blackpine_01"
              className="w-full bg-[#111315] border border-[#2C3138] rounded-md px-3 py-2 text-sm text-[#E6E9EC] focus:outline-none focus:border-[#3FA36C]"
            />
          </div>

          {tab === 'register' && (
            <div>
              <label className="block text-xs font-medium text-[#CBD2D9] mb-1">
                Email (Optional, Private)
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Never shown publicly"
                className="w-full bg-[#111315] border border-[#2C3138] rounded-md px-3 py-2 text-sm text-[#E6E9EC] focus:outline-none focus:border-[#3FA36C]"
              />
            </div>
          )}

          {tab === 'recover' && (
            <div>
              <label className="block text-xs font-medium text-[#CBD2D9] mb-1">
                Recovery Code
              </label>
              <input
                type="text"
                required
                value={recoveryCode}
                onChange={(e) => setRecoveryCode(e.target.value)}
                placeholder="LW-XXXXXXXX"
                className="w-full bg-[#111315] border border-[#2C3138] rounded-md px-3 py-2 text-sm font-mono-tabular text-[#E6E9EC] focus:outline-none focus:border-[#3FA36C]"
              />
            </div>
          )}

          {tab === 'owner_claim' && bootstrap.requiresEnvPasscode && (
            <div>
              <label className="block text-xs font-medium text-[#CBD2D9] mb-1">
                Owner Bootstrap Passcode
              </label>
              <input
                type="password"
                required
                value={passcode}
                onChange={(e) => setPasscode(e.target.value)}
                className="w-full bg-[#111315] border border-[#2C3138] rounded-md px-3 py-2 text-sm text-[#E6E9EC] focus:outline-none focus:border-[#3FA36C]"
              />
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-[#CBD2D9] mb-1">
              {tab === 'recover' ? 'New Password' : 'Password'}
            </label>
            <input
              type="password"
              required
              minLength={8}
              maxLength={128}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Minimum 8 characters"
              className="w-full bg-[#111315] border border-[#2C3138] rounded-md px-3 py-2 text-sm text-[#E6E9EC] focus:outline-none focus:border-[#3FA36C]"
            />
          </div>

          {error && (
            <div className="p-2.5 rounded bg-[#2B191B] border border-[#5E2D31] text-xs text-[#F2B8B8]">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 rounded-md bg-[#3FA36C] text-[#0E1310] text-sm font-semibold hover:bg-[#4EB57D] transition-colors flex items-center justify-center gap-2 disabled:opacity-50"
          >
            <KeyRound className="w-4 h-4" />
            <span>
              {loading
                ? 'Verifying...'
                : tab === 'login'
                  ? 'Sign In'
                  : tab === 'register'
                    ? 'Register Survivor'
                    : tab === 'recover'
                      ? 'Reset Password'
                      : 'Claim Owner Account'}
            </span>
          </button>
        </form>
      </div>
    </div>
  );
};
