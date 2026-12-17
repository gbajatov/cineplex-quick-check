import os, sys, unittest
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
import serve

class AllowList(unittest.TestCase):
    def test_allowed(self):
        for p in ["/api/v1/cinemas", "/api/v1/cinemas/1141/sessions",
                  "/api/v1/movies?date=2026-12-17&location=all&category=now",
                  "/api/v1/movies/HO00020516?date=2026-12-17&location=all",
                  "/api/v1/seat-plan/1141/88299"]:
            self.assertTrue(serve.ALLOWED.match(p), p)

    def test_blocked(self):
        for p in ["/api/v1/orders", "/api/v1/orders/abc", "/api/v1/seat-plan/1141/../../orders",
                  "/api/v1/cinemas/1141/sessions/../x", "/api/v1/movies?x=http://evil"]:
            self.assertFalse(serve.ALLOWED.match(p), p)

if __name__ == "__main__":
    unittest.main()
