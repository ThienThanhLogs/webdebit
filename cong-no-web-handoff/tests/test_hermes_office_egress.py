"""Cổng ra của container Hermes: chỉ đúng tên máy trong danh sách, cổng 443, không IP; chế độ công khai và chuyển thẳng (HERMES-HAO-01)."""

from __future__ import annotations

import socket
import sys
import threading
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "scripts" / "hermes-office"))
import egress_proxy

ALLOW = {"chatgpt.com"}


class EgressDecisionTests(unittest.TestCase):
    def test_allows_exact_host_on_443(self) -> None:
        self.assertEqual(egress_proxy.decide("CONNECT chatgpt.com:443 HTTP/1.1", ALLOW), ("chatgpt.com", 443))
        self.assertEqual(egress_proxy.decide("CONNECT ChatGPT.com:443 HTTP/1.1", ALLOW), ("chatgpt.com", 443))

    def test_refuses_everything_else(self) -> None:
        for line in ("CONNECT evil.chatgpt.com:443 HTTP/1.1", "CONNECT chatgpt.com.evil.net:443 HTTP/1.1", "CONNECT chatgpt.com:80 HTTP/1.1",
                     "CONNECT chatgpt.com:22 HTTP/1.1", "GET http://chatgpt.com/ HTTP/1.1", "CONNECT 1.1.1.1:443 HTTP/1.1", "CONNECT [::1]:443 HTTP/1.1",
                     "CONNECT hao:443 HTTP/1.1", "CONNECT chatgpt.com", ""):
            with self.subTest(line=line):
                self.assertIsNone(egress_proxy.decide(line, ALLOW))

    def test_empty_allow_list_refuses_all(self) -> None:
        self.assertIsNone(egress_proxy.decide("CONNECT chatgpt.com:443 HTTP/1.1", set()))


def resolver(table: dict[str, list[str]]):
    """getaddrinfo giả: tên → danh sách địa chỉ; tên lạ thì lỗi như DNS không có."""
    def resolve(host: str, port: int, **_: object) -> list:
        if host not in table:
            raise OSError("no such host")
        return [(None, None, None, "", (address, port)) for address in table[host]]
    return resolve


class PublicModeTests(unittest.TestCase):
    """HERMES-HAO-01: Hermes chat Telegram duyệt web được, nhưng không chạm dịch vụ trên hao, mạng nội bộ hay tailnet."""

    DNS = staticmethod(resolver({"api.telegram.org": ["149.154.167.220"], "example.org": ["93.184.215.14", "2606:2800:21f:cb07:6820:80da:af6b:8b2c"],
                    "intranet.example": ["10.0.0.5"], "hao.tailnet.example": ["100.74.1.2"], "mixed.example": ["93.184.215.14", "127.0.0.1"],
                    "v6local.example": ["fe80::1%eth0"], "dockerhost.example": ["172.17.0.1"], "empty.example": []}))

    def decide(self, line: str) -> tuple[str, int] | None:
        return egress_proxy.decide(line, ALLOW, public=True, resolve=self.DNS)

    def test_public_hosts_go_to_the_checked_address(self) -> None:
        self.assertEqual(self.decide("CONNECT api.telegram.org:443 HTTP/1.1"), ("149.154.167.220", 443))
        self.assertEqual(self.decide("CONNECT example.org:443 HTTP/1.1"), ("93.184.215.14", 443))
        self.assertEqual(self.decide("CONNECT chatgpt.com:443 HTTP/1.1"), ("chatgpt.com", 443), "tên trong danh sách vẫn như cũ")

    def test_private_loopback_tailnet_and_unknown_are_refused(self) -> None:
        for host in ("intranet.example", "hao.tailnet.example", "mixed.example", "v6local.example", "dockerhost.example", "empty.example",
                     "nowhere.example"):
            with self.subTest(host=host):
                self.assertIsNone(self.decide(f"CONNECT {host}:443 HTTP/1.1"))

    def test_public_mode_keeps_port_ip_and_method_rules(self) -> None:
        for line in ("CONNECT example.org:80 HTTP/1.1", "CONNECT 93.184.215.14:443 HTTP/1.1", "GET http://example.org/ HTTP/1.1"):
            with self.subTest(line=line):
                self.assertIsNone(self.decide(line))

    def test_without_public_mode_unknown_public_host_is_refused(self) -> None:
        self.assertIsNone(egress_proxy.decide("CONNECT example.org:443 HTTP/1.1", ALLOW, resolve=self.DNS))


class RelayTests(unittest.TestCase):
    def test_parses_listen_port_and_fixed_ip(self) -> None:
        self.assertEqual(egress_proxy.parse_relays("20128=10.1.2.3:20128, 9000=[fd00::1]:80"),
                         [(20128, ("10.1.2.3", 20128)), (9000, ("fd00::1", 80))])
        self.assertEqual(egress_proxy.parse_relays(""), [])

    def test_rejects_names_bad_ports_and_proxy_port(self) -> None:
        for value in ("20128=router.local:20128", "0=10.1.2.3:1", "20128=10.1.2.3:70000", "3128=10.1.2.3:80", "20128", "x=10.1.2.3:80"):
            with self.subTest(value=value), self.assertRaises(ValueError):
                egress_proxy.parse_relays(value)

    def test_splice_copies_both_ways_until_close(self) -> None:
        a_out, a_in = socket.socketpair()
        b_out, b_in = socket.socketpair()
        worker = threading.Thread(target=egress_proxy.splice, args=(a_in, b_in))
        worker.start()
        a_out.sendall(b"hoi")
        self.assertEqual(b_out.recv(10), b"hoi")
        b_out.sendall(b"dap")
        self.assertEqual(a_out.recv(10), b"dap")
        a_out.close()
        worker.join(5)
        self.assertFalse(worker.is_alive())
        for sock in (a_in, b_out, b_in):
            sock.close()


if __name__ == "__main__":
    unittest.main()
