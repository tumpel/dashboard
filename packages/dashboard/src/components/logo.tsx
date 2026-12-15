export const logoSrc = `${import.meta.env.BASE_URL}logo128.png`;

export const Logo = () => (
  <span className="flex items-center gap-2">
    <img src={logoSrc} alt="" width={28} height={28} />
    <span className="text-body font-label tracking-tight">Tumpel</span>
  </span>
);
