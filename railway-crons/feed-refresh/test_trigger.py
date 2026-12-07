import importlib.util
import pathlib
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location("trigger", pathlib.Path(__file__).with_name("trigger.py"))
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)
NOW = 1800000000

def stamp(n):
    return m.dt.datetime.fromtimestamp(n, m.dt.timezone.utc).isoformat()

def feed(age=0, **changes):
    return {"schemaVersion": 1, "stream": "messages", "status": "live", "archiveComplete": True,
            "sourceFetchedAt": stamp(NOW-age), "records": [], **changes}

class Fake:
    def __init__(self, feeds, runs=None, dispatch_status=204, workflow_state="active"):
        self.feeds = list(feeds)
        self.runs = runs or []
        self.dispatch_status = dispatch_status
        self.workflow_state = workflow_state
        self.calls = []
    def request(self, url, **kwargs):
        self.calls.append((url, kwargs))
        if url == m.FEED_URL:
            value = self.feeds.pop(0) if len(self.feeds)>1 else self.feeds[0]
            if isinstance(value, Exception): raise value
            return 200, value
        if url == m.API: return 200, {'state': self.workflow_state}
        if url.endswith('/enable'): return 204, None
        if '/runs?' in url: return 200, {'workflow_runs':self.runs}
        return self.dispatch_status, None

class WatchdogTests(unittest.TestCase):
    def run_refresh(self, fake, token='github_pat_fixture', **kwargs):
        clock=[NOW]
        def sleep(seconds):clock[0]+=seconds
        return m.refresh(fake,token,now=lambda:clock[0],sleep=sleep, **kwargs)
    def test_fresh_feed_needs_no_credential_or_dispatch(self):
        f=Fake([feed(120)])
        self.assertEqual(self.run_refresh(f, '')['action'],'fresh-no-op')
        self.assertEqual(len(f.calls),1)
    def test_stale_feed_dispatches_exact_main_and_waits_for_public_freshness(self):
        f=Fake([feed(3600),feed(3600),feed(10)])
        self.assertEqual(self.run_refresh(f)['action'],'dispatched')
        self.assertEqual([kw['body'] for url,kw in f.calls if url.endswith('/dispatches')],[{'ref':'main'}])
        self.assertTrue(all('token' not in kw for url,kw in f.calls if url==m.FEED_URL))
    def test_active_main_run_is_not_canceled_or_duplicated(self):
        f=Fake([feed(3600),feed(0)],runs=[{'head_branch':'main','status':'in_progress','created_at':stamp(NOW-100)}])
        self.assertEqual(self.run_refresh(f)['action'],'await-existing-run')
        self.assertFalse(any(url.endswith('/dispatches') for url,_ in f.calls))
    def test_expired_active_run_does_not_prevent_recovery(self):
        f=Fake([feed(3600),feed()],runs=[{'head_branch':'main','status':'queued','created_at':stamp(NOW-3600)}])
        self.assertEqual(self.run_refresh(f)['action'],'dispatched')
    def test_missing_or_broad_credential_fails_closed(self):
        for token in ['', 'gho_fixture', 'ghp_fixture']:
            with self.subTest(token=token),self.assertRaisesRegex(m.RefreshError,'repository-limited'):
                self.run_refresh(Fake([feed(3600)]),token)
    def test_unavailable_or_partial_feed_can_recover(self):
        for bad in [m.RefreshError('down'),feed(0,archiveComplete=False),feed(0,status='stale')]:
            with self.subTest(bad=bad):
                self.assertTrue(self.run_refresh(Fake([bad,feed()]))['ok'])
    def test_failed_dispatch_is_not_success(self):
        with self.assertRaisesRegex(m.RefreshError,'accept'):
            self.run_refresh(Fake([feed(3600)],dispatch_status=403))
    def test_accepted_but_failed_publication_times_out(self):
        with self.assertRaisesRegex(m.RefreshError,'within 10 minutes'):
            self.run_refresh(Fake([feed(3600)]))
    def test_invalid_and_future_timestamps_are_rejected(self):
        for value in ['',None,'not-a-date','2026-01-01',stamp(NOW+301)]:
            with self.subTest(value=value),self.assertRaises(m.RefreshError):
                m.feed_state(feed(sourceFetchedAt=value),NOW)
    def test_freshness_boundary_and_empty_complete_archive(self):
        f=Fake([feed(m.MAX_AGE_SECONDS),feed()])
        self.assertEqual(self.run_refresh(f)['action'],'dispatched')
        self.assertEqual(m.feed_state(feed(),NOW)['records'],0)
    def test_disabled_is_explicit_and_never_touches_network(self):
        with patch('sys.argv',['trigger.py']),patch.dict(m.os.environ,{},clear=True),patch.object(m,'Transport')as transport,patch('builtins.print')as output:
            self.assertEqual(m.main(),0);transport.assert_not_called()
            self.assertIn('not-enabled',output.call_args.args[0])
    def test_deliberately_disabled_workflow_is_not_overridden(self):
        f=Fake([feed(3600)], workflow_state='disabled_manually')
        with self.assertRaisesRegex(m.RefreshError,'deliberately disabled'):
            self.run_refresh(f)
        self.assertFalse(any(url.endswith('/enable') or url.endswith('/dispatches') for url,_ in f.calls))
    def test_inactivity_disabled_schedule_is_restored(self):
        f=Fake([feed(3600),feed()], workflow_state='disabled_inactivity')
        self.assertTrue(self.run_refresh(f)['ok'])
        self.assertEqual([kw.get('method') for url,kw in f.calls if url.endswith('/enable')],['PUT'])
    def test_explicit_recovery_test_requires_actual_timestamp_advancement(self):
        f=Fake([feed(100),feed(100),feed()])
        self.assertEqual(self.run_refresh(f,verify_recovery=True)['action'],'dispatched')
        self.assertEqual(len([url for url,_ in f.calls if url==m.FEED_URL]),3)
    def test_credential_cannot_go_to_another_destination(self):
        with self.assertRaisesRegex(m.RefreshError,'destination rejected'):
            m.Transport().request('https://example.com',token='github_pat_fixture')

if __name__=='__main__':unittest.main()
