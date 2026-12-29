export type UpdateRequest =
  | { action: 'inspect' | 'check' }
  | { action: 'automatic'; enabled: boolean }
  | { action: 'install'; token: string; unattended: boolean }

export type UpdateResult = {
  managed: boolean
  enabled: boolean
  version?: string
  token?: string
  installed?: boolean
}

export type UpdateClient = (request: UpdateRequest, progress?: (value: string) => void) => Promise<UpdateResult>
