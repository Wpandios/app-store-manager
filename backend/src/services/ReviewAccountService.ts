export interface CommonReviewAccount {
  loginType: 1 | 2;
  account?: string;
  password?: string;
  phoneNumber?: string;
  verificationCode?: string;
  loginPath?: string;
  notes?: string;
}

export class ReviewAccountService {
  getCommonReviewAccount(app: any): CommonReviewAccount | null {
    const account: CommonReviewAccount = {
      loginType: Number(app?.review_login_type) === 2 ? 2 : 1,
      account: this.clean(app?.review_account),
      password: this.clean(app?.review_password),
      phoneNumber: this.clean(app?.review_phone_number),
      verificationCode: this.clean(app?.review_verification_code),
      loginPath: this.clean(app?.review_login_path),
      notes: this.clean(app?.review_notes),
    };

    if (
      !account.account &&
      !account.password &&
      !account.phoneNumber &&
      !account.verificationCode &&
      !account.loginPath &&
      !account.notes
    ) {
      return null;
    }

    return account;
  }

  buildXiaomiTestAccount(app: any, explicitValue?: string | null) {
    const normalizedExplicit = this.clean(explicitValue);
    if (normalizedExplicit) {
      return normalizedExplicit;
    }

    const common = this.getCommonReviewAccount(app);
    if (!common) {
      return undefined;
    }

    const payload: Record<string, any> = {
      zh_CN: {
        login_type: common.loginType,
      },
    };

    if (common.account) payload.zh_CN.account = common.account;
    if (common.password) payload.zh_CN.password = common.password;
    if (common.phoneNumber) payload.zh_CN.phone_number = common.phoneNumber;
    if (common.verificationCode) payload.zh_CN.verification_code = common.verificationCode;

    const extraInfo: Record<string, string> = {};
    if (common.loginPath) extraInfo.login_path = common.loginPath;
    if (common.notes) extraInfo.notes = common.notes;
    if (Object.keys(extraInfo).length > 0) {
      payload.zh_CN.extra_info = extraInfo;
    }

    return JSON.stringify(payload);
  }

  buildReviewNote(
    app: any,
    explicitValue?: string | null,
    options: { fallbackText?: string | null } = {}
  ) {
    const normalizedExplicit = this.clean(explicitValue);
    if (normalizedExplicit) {
      return normalizedExplicit;
    }

    const common = this.getCommonReviewAccount(app);
    if (!common) {
      return this.clean(options.fallbackText) || undefined;
    }

    const lines: string[] = [];
    lines.push(
      common.loginType === 2 ? '测试方式：短信验证码登录' : '测试方式：账号密码登录'
    );

    if (common.account) lines.push(`测试账号：${common.account}`);
    if (common.password) lines.push(`测试密码：${common.password}`);
    if (common.phoneNumber) lines.push(`测试手机号：${common.phoneNumber}`);
    if (common.verificationCode) lines.push(`验证码：${common.verificationCode}`);
    if (common.loginPath) lines.push(`登录路径：${common.loginPath}`);
    if (common.notes) lines.push(`补充说明：${common.notes}`);

    const generated = lines.join('\n').trim();
    if (generated) {
      return generated;
    }

    return this.clean(options.fallbackText) || undefined;
  }

  private clean(value: unknown) {
    const normalized = String(value ?? '').trim();
    return normalized || undefined;
  }
}

export default ReviewAccountService;
