import test from 'node:test';
import assert from 'node:assert/strict';
import {noticeLifetimeMs} from '../apps/console-web/src/components/useAutoDismissNotice.ts';
test('success disappears promptly',()=>assert.equal(noticeLifetimeMs('success'),3500));
test('errors remain readable then automatically disappear',()=>assert.equal(noticeLifetimeMs('error'),8000));
test('generic info notices also have a finite duration',()=>assert.equal(noticeLifetimeMs('info'),5000));
