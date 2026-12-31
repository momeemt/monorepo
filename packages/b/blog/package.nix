{
  pkgs,
  site ? "https://blog.momee.mt",
}: let
  inherit (pkgs) lib;

  src = lib.fileset.toSource {
    root = ./.;
    fileset = lib.fileset.unions [
      ./astro.config.ts
      ./package-lock.json
      ./package.json
      ./public
      ./src
      ./tsconfig.json
    ];
  };
in
  pkgs.buildNpmPackage {
    pname = "blog";
    version = "unstable-2026-05-29";

    inherit src;

    npmDepsHash = "sha256-sieiF2hslJepVXMinJQrCK7QYap3xxDOpxQ+bqYY32k=";
    nodejs = pkgs.nodejs_24;

    BLOG_SITE = lib.removeSuffix "/" site;
    BLOG_LINK_PREVIEWS_OFFLINE = "1";

    npmBuildScript = "build";

    installPhase = ''
      runHook preInstall

      mkdir -p "$out"
      cp -R dist/. "$out"/

      runHook postInstall
    '';

    meta = {
      description = "Astro static blog for blog.momee.mt";
      homepage = "https://blog.momee.mt";
      license = lib.licenses.mit;
    };
  }
