import { signAcs3 } from '../supabase/functions/send-sms-hook/pnvs.ts'

function check(value: unknown, message: string): asserts value {
  if (!value) throw new Error(message)
}

Deno.test(
  'Aliyun ACS3 signature matches official known-answer vector without networking',
  async () => {
    const result = await signAcs3({
      host: 'ecs.cn-shanghai.aliyuncs.com',
      action: 'RunInstances',
      version: '2014-05-26',
      query: {
        ImageId: 'win2019_1809_x64_dtc_zh-cn_40G_alibase_20230811.vhd',
        RegionId: 'cn-shanghai'
      },
      accessKeyId: 'YourAccessKeyId',
      accessKeySecret: 'YourAccessKeySecret',
      date: '2023-10-26T10:22:32Z',
      nonce: '3156853299f313e23d1673dc12e1703d'
    })
    check(
      result.headers.Authorization.endsWith(
        'Signature=06563a9e1b43f5dfe96b81484da74bceab24a1d853912eee15083a6f0f3283c0'
      ),
      'matches official V3 example'
    )
  }
)
