// #46: the Dockerfile builds the collector in a golang stage and ships it as /app/build/collector.
import { describe, expect, test } from 'bun:test';
import { dockerfileArgs, dockerfileBaseImages, dockerfileCopiesFrom, dockerfileStages } from '../support/deploy.ts';

describe('given the repository, when the Dockerfile is read', () => {
  test('it has a stage FROM golang:1.27-bookworm', () => {
    expect(dockerfileBaseImages()).toContain('golang:1.27-bookworm');
  });

  test('a RUN builds with CGO_ENABLED=0 and go build', () => {
    const runs = dockerfileArgs('RUN');
    expect(runs.some((r) => /CGO_ENABLED=0/.test(r) && /go build/.test(r))).toBe(true);
  });

  test('a COPY --from=<the golang stage> puts the binary into /app/build/collector', () => {
    const goStage = dockerfileStages().find((s) => s.image === 'golang:1.27-bookworm');
    expect(goStage?.name).toBeTruthy();
    const copy = dockerfileCopiesFrom().find((c) => c.from === goStage?.name && /\/app\/build\/collector\s*$/.test(c.args));
    expect(copy).toBeDefined();
  });

  test('it still has a debian:bookworm-slim stage and EXPOSE 8080', () => {
    expect(dockerfileBaseImages()).toContain('debian:bookworm-slim');
    expect(dockerfileArgs('EXPOSE').join(' ')).toMatch(/\b8080\b/);
  });
});
