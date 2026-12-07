import importlib.util
from pathlib import Path
import unittest
spec=importlib.util.spec_from_file_location('access_window',Path(__file__).with_name('access-window.py'))
mod=importlib.util.module_from_spec(spec);spec.loader.exec_module(mod)
BASE='geo $coachmode_admin_ip {\n default 0;\n 1.1.1.1/32 1;\n}\nmap "$server_port:$coachmode_admin_ip" $coachmode_closed_denied {\n default 1;\n "443:1" 0;\n "8443:0" 0;\n "8443:1" 0;\n}\n'
class AccessWindowTests(unittest.TestCase):
 def test_exact_public_only(self):
  for ip in ['0.0.0.0','127.0.0.1','10.1.1.1','169.254.1.1','8.8.8.0/24','::1','8.8.8.8; allow all;']:
   with self.assertRaises(ValueError):mod.public_ip(ip)
 def test_expiry_and_base(self):
  text,state=mod.render(BASE,{'8.8.8.8':200,'9.9.9.9':99},100)
  self.assertIn('8.8.8.8/32 1;',text);self.assertNotIn('9.9.9.9',text);self.assertIn('1.1.1.1/32 1;',text)
  self.assertEqual(state,{'8.8.8.8':200});self.assertTrue(text.endswith(BASE[BASE.index('map '):]))
 def test_expired_all_restores_base(self):self.assertEqual(mod.render(BASE,{'8.8.8.8':99},100),(BASE,{}))
 def test_unexpected_gate(self):
  with self.assertRaises(ValueError):mod.render(BASE.replace('geo $coachmode_admin_ip','geo $http_x_forwarded_for'),{},0)
if __name__=='__main__':unittest.main()
