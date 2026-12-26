import GoogleProvider from 'next-auth/providers/google';
import GitHubProvider from 'next-auth/providers/github';

/**
 * Shared auth options — imported by both the NextAuth route and the
 * bookmarks API (via getServerSession). Providers are conditional: only the
 * ones whose credentials exist in the environment are enabled, so the app
 * still boots with zero or one provider configured.
 */
function buildProviders() {
  const providers = [];
  const allow = (String(process.env.AUTH_PROVIDERS || 'google,github')).split(',');

  if (allow.includes('google') && process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET) {
    providers.push(GoogleProvider({
      clientId: process.env.GOOGLE_CLIENT_ID,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET,
    }));
  }
  if (allow.includes('github') && process.env.GITHUB_CLIENT_ID && process.env.GITHUB_CLIENT_SECRET) {
    providers.push(GitHubProvider({
      clientId: process.env.GITHUB_CLIENT_ID,
      clientSecret: process.env.GITHUB_CLIENT_SECRET,
    }));
  }
  return providers;
}

export const authOptions = {
  providers: buildProviders(),
  session: { strategy: 'jwt' },
  secret: process.env.NEXTAUTH_SECRET,
  callbacks: {
    async jwt({ token, account, profile }) {
      if (account && profile) {
        token.provider = account.provider;
        // prefer the verified-ish email; github may hide it — fall back to a
        // provider-scoped key so the account still gets its own collection
        token.bookmarkKey =
          (profile.email || token.email ||
           `${account.provider}:${(profile.login || profile.sub || token.sub || 'user')}`).toLowerCase();
      }
      return token;
    },
    async session({ session, token }) {
      if (session.user) {
        session.user.bookmarkKey = token.bookmarkKey || (session.user.email || '').toLowerCase();
        session.user.provider = token.provider || null;
      }
      return session;
    },
  },
};
