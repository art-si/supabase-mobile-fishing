import { UserFacingError } from '@mobile-core/user-facing-error'
export { UserFacingError }

/** Public error copy is a whitelist, never a vendor response or SDK diagnostic. */
export const serviceErrorMessages: Readonly<Record<string, string>> = {
  CAMERA_PERMISSION_DENIED: '相机权限未开启，请在系统设置中允许钓友集使用相机，再点拍照重试。',
  CAMERA_UNAVAILABLE: '当前设备暂时无法打开相机，可从相册选择图片。',
  CAMERA_READ_FAILED: '未能读取刚拍的照片，请重新拍摄或从相册选择。',
  CAMERA_CAPTURE_FAILED: '本次拍照未完成，请重试或从相册选择。',
  SERVICE_UNAVAILABLE: '服务暂时不可用，请稍后重试',
  DISCOVERY_LIMIT: '推荐次数已达上限，请稍后再试。',
  DISCOVERY_INVALID_SHARE: '请检查分享的钓位名称、公开链接和摘录。',
  FENCE_INVALID_NOTICE: '请填写有效的政府公告链接和禁钓条款。',
  SPOT_LOCATION_PROHIBITED: '此位置已标记为禁钓，不能创建钓位。请更换位置。',
  SPOT_LOCATION_REQUIRED: '请先确认实际钓位位置，再保存。',
  SPOT_BAN_CHECK_UNAVAILABLE: '禁钓范围暂未核对，请稍后重试。',
  FENCE_AI_UNAVAILABLE: '暂时无法分析公告，可返回地图手动圈选。',
  SOCIAL_UNAVAILABLE: '该平台暂不支持绑定。',
  SOCIAL_EXPIRED: '本次授权已失效，请重新发起绑定。',
  SOCIAL_FAILED: '平台授权未完成，请重新绑定。',
  SOCIAL_ALREADY_BOUND: '该平台已绑定，请刷新后查看。',
  SOCIAL_CONFLICT: '这个平台账号已绑定其他钓友集账号。',
  PASSWORD_REQUIRED: '请输入登录密码',
  PASSWORD_INCORRECT: '手机号或密码不正确，可使用短信登录',
  PASSWORD_WEAK: '密码需为 8–64 位，包含字母和数字',
  ACCOUNT_IDENTITY_INVALID: '请重新登录后再管理账号',
  ACCOUNT_IDENTITY_MISMATCH: '验证的账号与当前账号不一致，请重新登录',
  ACCOUNT_FLOW_EXPIRED: '请重新打开页面后重试',
  PHONE_PROOF_EXPIRED: '验证已过期，请重新验证原手机号',
  PHONE_UNCHANGED: '新手机号不能与原手机号相同',
  NEW_PHONE_CODE_REQUIRED: '请先获取新手机号的验证码',
  NETWORK_ERROR: '网络连接中断，请检查网络后重试',
  REQUEST_TIMEOUT: '请求超时，请稍后重试',
  VIDEO_TOO_LARGE: '视频不能超过 20MB，请选择较小的视频',
  VIDEO_UNSUPPORTED: '这个视频的格式或编码暂时无法读取，请重新选择视频',
  VIDEO_CONVERSION_UNAVAILABLE: '当前设备无法处理此视频格式，请导出为兼容的 MP4 后重选；原片未改动',
  VIDEO_CONVERSION_FAILED: '视频转换未完成，原片和正文已保留；请重试或换一段视频',
  VIDEO_SELECTION_FAILED: '暂时无法读取视频，请检查相册权限',
  VIDEO_UPLOAD_FAILED: '视频未上传，正文已保留；请重试或移除视频',
  POST_LOCATION_REQUIRED: '选择所在位置后再发布',
  MEDIA_LIMIT: '最多添加 9 项图片或视频，请减少后重选',
  MEDIA_SELECTION_FAILED: '暂时无法读取所选内容，请检查相册权限',
  MEDIA_SELECTION_IN_PROGRESS: '文件选择正在进行，请完成后再试',
  MEDIA_SELECTION_UNAVAILABLE: '当前微信暂不支持选择图片或视频，请更新微信后重试',
  MEDIA_PERMISSION_DENIED: '未取得相机或相册权限，请在微信设置中允许后重试',
  MEDIA_PRIVACY_REQUIRED: '微信隐私授权未完成，请重新打开小程序并同意隐私说明后再试',
  MEDIA_PRIVACY_UNDECLARED: '图片与视频选择暂未开放，请联系运营者完善小程序隐私说明',
  VIDEO_NOT_ALLOWED: '这里只支持照片，请在记录鱼情中分享视频',
  IMAGE_INPUT_TOO_LARGE: '图片文件过大，请选择 8MB 以内的图片',
  IMAGE_DIMENSIONS_TOO_LARGE: '照片分辨率过高，请先缩小照片后重试',
  IMAGE_UNSUPPORTED: '这张图片的格式或编码暂不支持，可导出为 JPG / PNG 后重选',
  IMAGE_PREPARATION_FAILED: '图片处理未完成，请重试或重新选择；原片未改动',
  PHOTO_SERVICE_UNAVAILABLE: '照片上传服务暂时不可用，可稍后单独重试',
  PHOTO_UPLOAD_FAILED: '照片未上传，正文已保留；请重试或移除该照片',
  MAP_NOT_CONFIGURED: '地图暂时无法使用，请稍后重试。',
  MAP_QUOTA_EXCEEDED: '地图暂时繁忙，请稍后重试。',
  MAP_PROVIDER_FAILED: '地图未能加载，请检查网络后重试',
  MAP_RESPONSE_INVALID: '地图预览未能加载，请重试',
  MAP_LOCATION_HIDDEN: '作者未开放可预览的位置，可以查看钓位说明',
  MAP_BACKEND_UNAVAILABLE: '地图暂时无法使用，请稍后重试。',
  MAP_LOAD_FAILED: '请检查网络连接后重试。',
  MAP_LOCATION_UNAVAILABLE: '暂时无法取得位置，可以搜索地点或手动选点',
  WEATHER_UNAVAILABLE: '天气暂时无法查询，请检查网络后重试',
  WEATHER_RESPONSE_INVALID: '这次没有取得完整的天气资料，请稍后重试',
  WEATHER_REGION_UNAVAILABLE: '未能识别天气区域，请搜索并选择附近的城市或地点',
  ZONE_EXPIRED: '这条提醒已经过期，请重新核实后再提交',
  NOT_AUTHENTICATED: '请先登录，草稿会保留',
  NOT_FOUND: '内容不存在或你暂时无权查看',
  AVATAR_UNAVAILABLE: '这张图片不可用作头像，请重新选择并上传',
  BLOCKED: '暂时无法与这位钓友互动',
  INVALID_INPUT: '请检查填写的信息',
  COMPOSITION_EMPTY: '写一点鱼情或添加照片，至少提供一项',
  COMPOSITION_TITLE_REQUIRED: '给这次记录起个名字',
  CATCH_DETAILS_REQUIRED: '这份日志包含多条渔获，请更新应用后再编辑；原记录未改动',
  COMMENTS_DISABLED: '当前无法发表评论',
  COMMENT_REPLIES_DISABLED: '当前无法回复评论',
  COMMENT_REQUEST_REUSED: '这次评论内容已变化，请刷新评论后再发送',
  COMMENT_REPLY_UNAVAILABLE: '原评论已删除或暂时不可见，请取消回复后重新发表',
  RATE_LIMIT: '操作较频繁，请稍后重试',
  PUBLICATION_RESTRICTED: '此账号暂时不能发布社区内容',
  FORBIDDEN: '你没有执行此操作的权限',
  INVALID_TRANSITION: '状态已变化，请刷新后再试',
  REVIEW_CONFLICT: '内容已更新或已被处理，请重新读取后再审核',
  EDIT_CONFLICT: '这条记录已有新版本，你的修改已保留，请重新读取后继续编辑',
  EDIT_REQUEST_REUSED: '本次提交内容已变化，请重新读取记录后再保存',
  AUTH_REQUIRED: '请先登录，草稿会保留',
  SELF_REVIEW: '不能审核自己的内容，请由另一位审核员处理',
  SELF_REPORT_REVIEW: '自己提交的举报或涉及自己的内容，请由另一位审核员处理',
  REPORT_ALREADY_SUBMITTED: '这份线索已提交，请刷新查看处理进度',
  RECENT_PHONE_VERIFICATION_REQUIRED: '请先退出并用短信重新登录，再于 5 分钟内完成注销',
  MEDIA_CLEANUP_FAILED: '图片清理未完成，账号尚未删除，请稍后重试',
  CLEANUP_REQUIRES_RETRY: '图片正在分批清理，请再次确认注销以继续',
  ACCOUNT_DELETION_FAILED: '账号未能完成注销，请稍后重试或联系运营者',
  SESSION_REVOCATION_FAILED: '无法撤销其他登录设备，本次未执行注销',
  SESSION_CHANGED: '账号状态已变化，请重新打开页面',
  AUTH_RESPONSE_INVALID: '登录未能完成，请重新登录',
  AUTH_CANCELLED: '已取消登录',
  AUTH_IN_PROGRESS: '登录正在进行，请稍候',
  CONSENT_REQUIRED: '请先阅读并同意用户协议和隐私政策',
  PHONE_AUTH_UNAVAILABLE: '本机号码登录暂时不可用，请使用短信登录',
  PHONE_AUTH_PROOF_INVALID: '本机号码登录未完成，请重试或使用短信登录',
  AUTH_SECURITY_UNAVAILABLE: '短信验证暂时不可用，请稍后再试',
}

export function serviceErrorMessage(code: string): string | undefined {
  return Object.prototype.hasOwnProperty.call(serviceErrorMessages, code)
    ? serviceErrorMessages[code]
    : undefined
}

export const unknownErrorMessage = '操作未完成，请稍后重试'

export function userErrorText(error: unknown): string {
  if (!error || typeof error !== 'object') return unknownErrorMessage
  const value = error as { code?: unknown; status?: unknown }
  if (typeof value.code === 'string') {
    const known = serviceErrorMessage(value.code)
    if (known) return known
  }
  if (error instanceof UserFacingError) return error.publicMessage || unknownErrorMessage
  if (value.status === 401) return '登录状态已失效，请重新登录'
  if (value.status === 429) return '操作过于频繁，请稍后再试'
  return unknownErrorMessage
}
