import http.server, socketserver, os

os.chdir('./dist')

class H(http.server.SimpleHTTPRequestHandler):
    def send_head(self):
        p = self.translate_path(self.path)
        # 파일이 없는 경로(딥 라우트)는 index.html로 대체 응답 (SPA fallback)
        if not os.path.exists(p) and not self.path.startswith('/_expo/'):
            self.path = '/index.html'
        return super().send_head()

    def log_message(self, *a): pass  # 접속 로그 끔 (원하면 이 메서드 삭제)

class S(socketserver.TCPServer):
    allow_reuse_address = True  # 서버 재시작 시 "Address already in use" 방지

with S(('', 8082), H) as s:  # '' = 모든 네트워크 인터페이스에 바인딩 — 폰에서 접속하려면 이 값이어야 함
    s.serve_forever()
