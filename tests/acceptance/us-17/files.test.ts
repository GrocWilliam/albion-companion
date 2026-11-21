// #17 criteria on the deployment files themselves: the Dockerfile, docker-compose.yml and the entrypoint's syntax.
// CI has no Docker: the files are read, never built or run as containers.
import { describe, expect, test } from 'bun:test';
import {
  checkEntrypointSyntax,
  composeFile,
  composeServiceEnv,
  dockerfileArgs,
  dockerfileBaseImages,
  ENTRYPOINT,
} from '../support/deploy.ts';

describe('given the Dockerfile', () => {
  test('it has a stage FROM debian:bookworm-slim', () => {
    expect(dockerfileBaseImages()).toContain('debian:bookworm-slim');
  });

  test('it contains EXPOSE 8080', () => {
    const exposed = dockerfileArgs('EXPOSE').flatMap((a) => a.split(/\s+/));
    expect(exposed.some((p) => p === '8080' || p === '8080/tcp')).toBe(true);
  });

  test('it installs postgresql-16', () => {
    expect(dockerfileArgs('RUN').some((cmd) => /(^|\s)postgresql-16(\s|$)/.test(cmd))).toBe(true);
  });

  test('it uses docker/entrypoint.sh as entrypoint', () => {
    const entrypoints = dockerfileArgs('ENTRYPOINT');
    expect(entrypoints.length).toBeGreaterThan(0);
    // The last ENTRYPOINT is the one the image uses.
    expect(entrypoints[entrypoints.length - 1]).toContain(ENTRYPOINT);
  });
});

describe('given docker-compose.yml', () => {
  test('it defines services web and postgres', () => {
    const services = composeFile()?.services ?? {};
    expect(Object.keys(services)).toContain('web');
    expect(Object.keys(services)).toContain('postgres');
  });

  test('web sets START_POSTGRES to 0', () => {
    const web = composeFile()?.services?.web;
    expect(composeServiceEnv(web).START_POSTGRES).toBe('0');
  });
});

describe('given bash -n docker/entrypoint.sh', () => {
  test('it exits 0', () => {
    const { code, stderr } = checkEntrypointSyntax();
    if (code !== 0) console.log(stderr);
    expect(code).toBe(0);
  });
});
