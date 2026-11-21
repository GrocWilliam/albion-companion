<script lang="ts">
  import { page } from '$app/state';
  import { setCookie } from '$lib/cookies';
  import { LANG_COOKIE, localizePath, type Locale } from '$lib/i18n';
  import { m } from '$lib/paraglide/messages';
  import { SERVER_COOKIE } from '$lib/servers';
  import { Footer, Header, LangSwitch, ServerSelect } from '$lib/ui';

  let { data, children } = $props();

  const lang = $derived<Locale>(page.params.lang === 'fr' ? 'fr' : 'en');
  const other = $derived<Locale>(lang === 'fr' ? 'en' : 'fr');
  const nav = $derived([
    { href: `/${lang}/builds`, label: m.common_nav_armory(), testid: 'header-nav-armory' },
    { href: `/${lang}/market`, label: m.common_nav_market(), testid: 'header-nav-market' },
    { href: `/${lang}/craft`, label: m.common_nav_forge(), testid: 'header-nav-forge' },
  ]);
  const servers = $derived([
    { value: 'europe', label: m.common_server_europe() },
    { value: 'west', label: m.common_server_west() },
    { value: 'east', label: m.common_server_east() },
  ]);
</script>

<div class="flex min-h-screen flex-col">
  <Header homeHref={`/${lang}`} logo={m.common_app_name()} {nav} navLabel={m.common_nav_label()}>
    <ServerSelect
      value={data.server}
      options={servers}
      label={m.common_server_label()}
      onchange={(value) => setCookie(SERVER_COOKIE, value)}
    />
    <LangSwitch
      href={localizePath(page.url.pathname, page.url.search, other)}
      label={other.toUpperCase()}
      title={other === 'fr' ? m.common_lang_fr() : m.common_lang_en()}
      onclick={() => setCookie(LANG_COOKIE, other)}
    />
  </Header>
  <div class="mx-auto w-full max-w-7xl flex-1 px-4 py-6">
    {@render children()}
  </div>
  <Footer
    credit={m.common_footer_credit()}
    disclaimer={m.common_footer_disclaimer()}
    aboutHref={`/${lang}/about`}
    aboutLabel={m.common_footer_about()}
  />
</div>
