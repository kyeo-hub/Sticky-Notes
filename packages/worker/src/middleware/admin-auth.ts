// 管理员认证中间件

export function isAdmin(request: Request, adminKey: string): boolean {
  return request.headers.get('X-Admin-Key') === adminKey
}

export function getAuthorId(request: Request): string | null {
  return request.headers.get('X-Author-Id')
}
