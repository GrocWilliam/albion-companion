// #105 criterion: the frozen craft tests us-81 to us-89 pass unchanged. CI runs each of their run.sh on its own
// (every tests/acceptance/*/run.sh), which covers "pass"; this test pins "unchanged": every file under their
// directories must match the SHA-256 it had on main when #105 started, and no file may be added or removed.
// Hashes are hard-coded because CI's shallow checkout has no `main` to diff against.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { expect, test } from 'bun:test';
import { ROOT } from '../support/repo.ts';

const FROZEN: Record<string, string> = {
  'tests/acceptance/us-81/docs.test.ts': '1d9889773ad291fd09be75aeaa451b79a27e0c4fb439d47fd15085e12950e5e7',
  'tests/acceptance/us-81/run.sh': '53f2daac16478c03a385d8ea82709fe8243061620aeede9bfe45345076e424d9',
  'tests/acceptance/us-81/toolchain.test.ts': '13659ba50e74ef4cb850637daf9d867809f6447b225baa4e7a56441ae96f2595',
  'tests/acceptance/us-82/constants.test.ts': '46fdfdff5358c68fde69907a0af81953148bbdd361763b93eeded6718b7f851d',
  'tests/acceptance/us-82/run.sh': 'e341ee87c7aaf4c11113917300963244ba1c641d805e1800562cd358c49e105c',
  'tests/acceptance/us-82/toolchain.test.ts': '92446cb1cb20c6506956190181806d7341780c60c4b8beaa6fdec2581d7f4a68',
  'tests/acceptance/us-83/craft.test.ts': 'a61a9b3c95b7f5a4f2d75e45de8605f7fb54493a71c24d6a5df5252194675584',
  'tests/acceptance/us-83/run.sh': '08988d419f5391265ebd7ed08d6b0f0b41f37c0bfb3012e8632cd6a0c6232f8f',
  'tests/acceptance/us-83/toolchain.test.ts': 'e9489e0d176c432727c1e188ad2566cd98335b90fd7a005214d618496dc1013a',
  'tests/acceptance/us-84/craft-chain.test.ts': '458b52a5413a0f3154aa7aebfb74c18b8bbdcdb493a4de688de79b87594dbccc',
  'tests/acceptance/us-84/run.sh': '8cc215540cbab46115c1f2a4f0bd1438e8f83381ca827cf3fadd8387019b8914',
  'tests/acceptance/us-84/toolchain.test.ts': '3a4b36832d09464bf4bd0322b1a039c09cf128683e7e4280a08927e81ffedee3',
  'tests/acceptance/us-85/craftable.test.ts': '62a9a1ee46fa0a3388da5ac220c9f233c800f3a7f2d2b0a6469d81439feec9c3',
  'tests/acceptance/us-85/names.test.ts': '9b599b39054e794ca9d8af2a1d91d2c9a226859f1ce0ea7a92d95932be457d8c',
  'tests/acceptance/us-85/run.sh': 'c539a79df5c98e72bbe9a1299abcd927252d0d787f75c6d202eef165851ea9c5',
  'tests/acceptance/us-85/toolchain.test.ts': 'd7a1e09af0764eb3722dbbe065698579998aff030528ca379b854b9617f82acc',
  'tests/acceptance/us-86/constants-missing.test.ts': 'c9c4cef5f8d323d6783a5bebf68f46e33c0a36665adc80c6df2b1b4a98c0fedd',
  'tests/acceptance/us-86/evaluate.test.ts': '7de2762aefc67cdd1f29ffa39de6e418587ae62cb8f2b368e6af56690d28f54e',
  'tests/acceptance/us-86/game-constants.test.ts': '733dee011895301366646793592c870730a22117b0351723569f0c9843a9ac39',
  'tests/acceptance/us-86/rate-limit.test.ts': 'c2d766733055f72587966f16a2771612f3578705c7ade6d20e6bc6f4b6ac477f',
  'tests/acceptance/us-86/run.sh': 'e61e172caa2141e829444498f876a41155619cbac1f22cb8f8d77bd52446ec9b',
  'tests/acceptance/us-86/toolchain.test.ts': '81fde4ea646c2ddbb85ddcec5098c966aac80afee62e8e17b6e83d870b104029',
  'tests/acceptance/us-87/docs.test.ts': '46110636b10e46002ab02e279d7db1fe5d6804518018e4e360516fd18e4ed10c',
  'tests/acceptance/us-87/run.sh': 'db04973cf7717a8b8d401fc3fb5a40c0ef0de321f3a4efd04467a355bcb5b5c3',
  'tests/acceptance/us-87/toolchain.test.ts': '4186a39638755adc6ed7544e3f5480893d5bff7788bd70bb111f9fcd96139ada',
  'tests/acceptance/us-88/browser.test.ts': '05a6e17cb3209ec1e3e20660f22abc428765208b53fd7d8ca288ff8ca4df6fc2',
  'tests/acceptance/us-88/errors.test.ts': 'f02694e3650da62b22b52cfc3e4a88fc2362d454917c0224651a79a76cf9066b',
  'tests/acceptance/us-88/i18n.test.ts': 'c49e610a2d2c87deb9a5ed5a793c994dc3135ee61f8a8afe2c58e689a1737812',
  'tests/acceptance/us-88/page.test.ts': '93dacd205bf3c8ef55e462bb96036e546b3be2810ef6e0274ebf916fa606407f',
  'tests/acceptance/us-88/run.sh': '5da1758f3fe38109426fa430772d7e187a9189c56c720116784a1fc827af0137',
  'tests/acceptance/us-88/toolchain.test.ts': '11800c010b881faf7d9770fcd83b8a577fe7d080b0a76cbf7c2a2ec0ca09fe79',
  'tests/acceptance/us-89/browser.test.ts': 'e8fd757cfa13d9cfb76f8c0744cbde22b7a97b2198b9861c916366efd2c27194',
  'tests/acceptance/us-89/i18n.test.ts': 'c3302c4c820e8998297186df0fa043e88a58ec7ed30a15a30e0e0db42789f3fb',
  'tests/acceptance/us-89/page.test.ts': '5a8bbbf111c94a0b917a3b3864873aede74e71ea59eb08ca1456558a5439ea40',
  'tests/acceptance/us-89/run.sh': '1bec59a7ef337395a2d9107babb75c632d47d429bfb3c73685949990b30d097e',
  'tests/acceptance/us-89/toolchain.test.ts': '1f31ef509991a4c46abfe9cf0208322d597c050eb0227027b15b9f5400601760',
};

const walk = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(join(dir, e.name)) : [relative(ROOT, join(dir, e.name))],
  );

test('the frozen acceptance tests us-81 to us-89 are unchanged since main', () => {
  const dirs = [81, 82, 83, 84, 85, 86, 87, 88, 89].map((n) => join(ROOT, `tests/acceptance/us-${n}`));
  const actual: Record<string, string> = {};
  for (const file of dirs.flatMap(walk).sort()) {
    actual[file] = createHash('sha256').update(readFileSync(join(ROOT, file))).digest('hex');
  }
  expect(actual).toEqual(FROZEN);
});
