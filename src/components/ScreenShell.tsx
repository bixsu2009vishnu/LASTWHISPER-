import React from 'react';
import type { PublicProfile } from '../../shared/types.ts';

export type ScreenRoute =
  | 'splash'
  | 'auth'
  | 'menu'
  | 'lobby'
  | 'matchmaking'
  | 'loading'
  | 'gameplay'
  | 'results'
  | 'store'
  | 'inventory'
  | 'ranking'
  | 'profile'
  | 'settings'
  | 'owner';

interface ScreenShellProps {
  profile: PublicProfile | null;
  activeRoute: ScreenRoute;
  onNavigate: (route: ScreenRoute) => void;
  children: React.ReactNode;
}

export const ScreenShell: React.FC<ScreenShellProps> = ({
  profile,
  activeRoute,
  onNavigate,
  children,
}) => {
  const navItems: Array<{ route: ScreenRoute; label: string }> = [
    { route: 'menu', label: 'Menu' },
    { route: 'lobby', label: 'Lobby' },
    { route: 'store', label: 'Store' },
    { route: 'inventory', label: 'Inventory' },
    { route: 'ranking', label: 'Rankings' },
  ];

  return (
    <div className="w-full h-full flex flex-col bg-[#111315] text-[#E6E9EC] overflow-hidden">
      {/* Clean 3-zone Top Bar Contract */}
      <header className="h-14 shrink-0 px-6 border-b border-[#262B31] bg-[#14171A] flex items-center justify-between gap-8">
        <button
          type="button"
          onClick={() => onNavigate('menu')}
          className="font-display text-2xl font-bold tracking-wider text-[#E6E9EC] whitespace-nowrap shrink-0 hover:text-[#3FA36C] transition-colors"
        >
          LAST WHISPER
        </button>

        {profile && (
          <nav className="flex items-center gap-6 text-sm font-medium text-[#9AA1A9] overflow-x-auto">
            {navItems.map((item) => (
              <button
                key={item.route}
                type="button"
                onClick={() => onNavigate(item.route)}
                className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors ${
                  activeRoute === item.route
                    ? 'text-[#E6E9EC] border-[#3FA36C]'
                    : 'border-transparent hover:text-[#E6E9EC]'
                }`}
              >
                {item.label}
              </button>
            ))}
            {profile.role === 'owner' && (
              <button
                type="button"
                onClick={() => onNavigate('owner')}
                className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors ${
                  activeRoute === 'owner'
                    ? 'text-[#6FE0A0] border-[#3FA36C]'
                    : 'border-transparent hover:text-[#E6E9EC]'
                }`}
              >
                Security Console
              </button>
            )}
          </nav>
        )}

        <div className="flex items-center gap-4 shrink-0">
          {profile && (
            <div className="hidden sm:flex items-center gap-2 text-xs text-[#9AA1A9] font-mono-tabular whitespace-nowrap">
              <span className="text-[#E6E9EC] font-medium">{profile.username}</span>
              <span aria-hidden="true">·</span>
              <span className="text-[#3FA36C]">{profile.lwCoins} LW</span>
              <span aria-hidden="true">·</span>
              <span>{profile.rankTier}</span>
            </div>
          )}
          <button
            type="button"
            onClick={() => onNavigate(profile ? 'settings' : 'auth')}
            className="px-4 py-1.5 rounded-md bg-[#202429] border border-[#323840] text-xs font-semibold text-[#E6E9EC] hover:border-[#3FA36C] transition-colors whitespace-nowrap shrink-0"
          >
            {profile ? 'Settings' : 'Sign In'}
          </button>
        </div>
      </header>

      <main className="flex-1 overflow-y-auto p-5">{children}</main>
    </div>
  );
};
