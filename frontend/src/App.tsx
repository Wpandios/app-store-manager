import { useState, useEffect, useCallback } from 'react'
import {
  ConfigProvider, Layout, Menu, Button, Table, Modal, Form, Input, Select,
  Tag, Space, Upload, message, Tabs, Card, Statistic, Badge, Popconfirm,
  Typography, Divider, Descriptions, Row, Col, Switch, Alert, Empty, Spin,
  Steps, Tooltip
} from 'antd'
import {
  AppstoreOutlined, ShopOutlined, CloudUploadOutlined,
  PlusOutlined, EditOutlined, DeleteOutlined, ReloadOutlined, LogoutOutlined,
  DashboardOutlined, SettingOutlined, AndroidOutlined, CheckCircleOutlined,
  ClockCircleOutlined, CloseCircleOutlined, SyncOutlined, UploadOutlined,
  EyeOutlined, TeamOutlined, KeyOutlined, ArrowLeftOutlined, InboxOutlined,
  SafetyOutlined, FileDoneOutlined, InfoCircleOutlined
} from '@ant-design/icons'
import zhCN from 'antd/locale/zh_CN'
import type { UploadProps } from 'antd'
import api, { createUploadUrl, toServerUrl } from './api'
import './App.css'

const { Sider, Content, Header } = Layout
const { Title, Text, Paragraph } = Typography
const { Option } = Select
const { TabPane } = Tabs

const STORE_COLORS: Record<string, string> = {
  huawei: '#CF0A2C', xiaomi: '#FF6900', oppo: '#1D6FA4', vivo: '#415FFF'
}
const STORE_NAMES: Record<string, string> = {
  huawei: '华为', xiaomi: '小米', oppo: 'OPPO', vivo: 'vivo'
}
const REAL_RELEASE_STORE_CODES = ['huawei', 'xiaomi', 'oppo', 'vivo']
const STATUS_CONFIG: Record<string, { color: string; label: string; icon: any }> = {
  draft: { color: 'default', label: '草稿', icon: <EditOutlined /> },
  not_submitted: { color: 'default', label: '未提交', icon: <ClockCircleOutlined /> },
  pending: { color: 'default', label: '待处理', icon: <ClockCircleOutlined /> },
  uploading: { color: 'processing', label: '上传中', icon: <SyncOutlined spin /> },
  submitted: { color: 'processing', label: '已提交', icon: <SyncOutlined spin /> },
  reviewing: { color: 'warning', label: '审核中', icon: <SyncOutlined spin /> },
  approved: { color: 'success', label: '已通过', icon: <CheckCircleOutlined /> },
  rejected: { color: 'error', label: '已拒绝', icon: <CloseCircleOutlined /> },
  published: { color: 'success', label: '已发布', icon: <CheckCircleOutlined /> },
  cancelled: { color: 'default', label: '已撤回/取消', icon: <CloseCircleOutlined /> },
  failed: { color: 'error', label: '失败', icon: <CloseCircleOutlined /> },
}
const TERMINAL_RELEASE_STATUSES = ['published', 'failed', 'rejected', 'approved', 'cancelled']
const ONGOING_RELEASE_STATUSES = ['pending', 'uploading', 'submitted', 'reviewing']

message.config({
  top: 72,
  duration: 2.8,
  maxCount: 3,
})

const STORE_RESOURCE_LINKS: Record<string, {
  consoleUrl: string
  credentialLinks: Array<{ label: string; url: string }>
  withdrawLinks: Array<{ label: string; url: string }>
  credentialSteps: string[]
}> = {
  xiaomi: {
    consoleUrl: 'https://dev.mi.com/',
    credentialLinks: [
      { label: '自动发布文档', url: 'https://dev.mi.com/xiaomihyperos/documentation/detail?pId=1134' },
      { label: '小米开发者平台', url: 'https://dev.mi.com/' },
    ],
    withdrawLinks: [
      { label: '打开小米开发者平台', url: 'https://dev.mi.com/' },
      { label: '打开自动发布文档', url: 'https://dev.mi.com/xiaomihyperos/documentation/detail?pId=1134' },
    ],
    credentialSteps: [
      '登录小米开发者平台，确认目标应用已经在平台内创建完成。',
      '进入 API 管理或自动发布相关页面，记录开发者登录邮箱。',
      '生成访问私钥，并复制平台展示的公钥或证书内容。',
      '把邮箱、访问私钥、公钥/证书分别填回本页对应字段后保存。',
    ],
  },
  oppo: {
    consoleUrl: 'https://open.oppomobile.com/',
    credentialLinks: [
      { label: '发布版本文档', url: 'https://open.oppomobile.com/documentation/page/info?id=10999' },
      { label: '接口鉴权文档', url: 'https://open.oppomobile.com/documentation/page/info?id=10998' },
      { label: 'OPPO 开放平台', url: 'https://open.oppomobile.com/' },
    ],
    withdrawLinks: [
      { label: '打开 OPPO 开放平台', url: 'https://open.oppomobile.com/' },
      { label: '打开发布版本文档', url: 'https://open.oppomobile.com/documentation/page/info?id=10999' },
    ],
    credentialSteps: [
      '登录 OPPO 开放平台，在目标应用下开通开放接口能力。',
      '进入接口鉴权或 OAuth 配置页面，获取 Client ID 与 Client Secret。',
      '如平台页面展示应用 App ID，也建议一并记录，便于排查问题。',
      '回到本页填写 Client ID、Client Secret 和应用 ID 后保存。',
    ],
  },
  huawei: {
    consoleUrl: 'https://developer.huawei.com/consumer/cn/service/josp/agc/index.html',
    credentialLinks: [
      { label: '获取 Access Token 文档', url: 'https://developer.huawei.com/consumer/en/doc/development/AppGallery-connect-References/agcapi-obtain_token-0000001158365043' },
      { label: '提交审核文档', url: 'https://developer.huawei.com/consumer/en/doc/development/AppGallery-connect-References/agcapi-app-submit-0000001158245061' },
      { label: 'AppGallery Connect', url: 'https://developer.huawei.com/consumer/cn/service/josp/agc/index.html' },
    ],
    withdrawLinks: [
      { label: '打开 AppGallery Connect', url: 'https://developer.huawei.com/consumer/cn/service/josp/agc/index.html' },
      { label: '打开提交审核文档', url: 'https://developer.huawei.com/consumer/en/doc/development/AppGallery-connect-References/agcapi-app-submit-0000001158245061' },
    ],
    credentialSteps: [
      '登录 AppGallery Connect，打开“用户与访问”中的“API 客户端”。',
      '创建或查看 API 客户端，复制 Client ID 与 Client Secret。',
      '应用 ID 可以留空，系统会按包名自动查询；如果你已经知道，也可以一并填入。',
      '保存后即可用于华为更新上传和状态查询。',
    ],
  },
  vivo: {
    consoleUrl: 'https://dev.vivo.com.cn/',
    credentialLinks: [
      { label: 'vivo API 接入说明', url: 'https://dev.vivo.com.cn/documentCenter/doc/327' },
      { label: 'vivo 应用更新文档', url: 'https://dev.vivo.com.cn/documentCenter/doc/343' },
      { label: 'vivo 开发者平台', url: 'https://dev.vivo.com.cn/' },
    ],
    withdrawLinks: [
      { label: '打开 vivo 开发者平台', url: 'https://dev.vivo.com.cn/' },
      { label: '打开 vivo 更新文档', url: 'https://dev.vivo.com.cn/documentCenter/doc/343' },
    ],
    credentialSteps: [
      '登录 vivo 开发者平台，为目标应用申请“API 接口传包”相关能力。',
      '在接口能力或应用配置页获取 access_key 与 accessSecret。',
      '这里填写的是接口传包能力分配的密钥，不是普通应用信息页里的展示字段。',
      '保存后即可用于 vivo 自动更新上传和状态查询。',
    ],
  },
}

function formatBeijingDateTime(value?: string | number | Date | null) {
  if (!value) return '-'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '-'
  return new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).format(date).replace(/\//g, '-')
}

function formatBeijingDate(value?: string | number | Date | null) {
  if (!value) return '-'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '-'
  return new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date).replace(/\//g, '-')
}

function openExternalUrl(url?: string) {
  if (!url) return
  window.open(url, '_blank', 'noopener,noreferrer')
}

function getErrorText(error: any, fallback = '操作失败') {
  if (!error) return fallback
  if (typeof error === 'string') return error
  return error.message || error.msg || error.error || fallback
}

function showSuccess(title: string, detail?: string) {
  const content = detail && detail !== title ? `${title}：${detail}` : title
  message.success({ content })
}

function showInfo(title: string, detail?: string) {
  const content = detail && detail !== title ? `${title}：${detail}` : title
  message.info({ content, duration: 3.2 })
}

function showWarning(title: string, detail?: string) {
  const content = detail && detail !== title ? `${title}：${detail}` : title
  message.warning({ content, duration: 3.6 })
}

function showError(title: string, error?: any) {
  const detail = getErrorText(error, title)
  const content = detail === title ? title : `${title}：${detail}`
  message.error({ content, duration: 4.2 })
}

function StoreLinkButtons({ storeCode, links }: { storeCode: string; links: Array<{ label: string; url: string }> }) {
  return (
    <Space wrap>
      {links.map((link) => (
        <Button key={`${storeCode}-${link.label}`} size="small" onClick={() => openExternalUrl(link.url)}>
          {link.label}
        </Button>
      ))}
    </Space>
  )
}

function showManualWithdrawGuide(record: any) {
  const storeCode = record?.store_code
  const storeName = STORE_NAMES[storeCode] || record?.store_name || '应用商店'
  const links = STORE_RESOURCE_LINKS[storeCode]?.withdrawLinks || []

  Modal.info({
    title: `${storeName} 暂不支持后台直接撤回`,
    width: 640,
    okText: '知道了',
    content: (
      <Space direction="vertical" size={12} style={{ width: '100%' }}>
        <Alert
          type="warning"
          showIcon
          message="请前往商店后台手动撤回"
          description={`当前这条发布记录已经进入 ${STATUS_CONFIG[record?.status || 'submitted']?.label || '已提交'} 阶段，系统暂未接入 ${storeName} 的官方撤回审核接口。为避免误导，这里不会假装撤回成功。`}
        />
        <div>
          <Text strong>建议操作</Text>
          <ol style={{ margin: '8px 0 0', paddingLeft: 20 }}>
            <li>打开对应商店控制台，找到当前应用的版本审核记录。</li>
            <li>在商店后台执行撤回、撤销审核或终止提审。</li>
            <li>回到本系统点“刷新结果”，让发布记录同步为最新状态。</li>
          </ol>
        </div>
        {links.length > 0 && (
          <div>
            <Text strong>快捷入口</Text>
            <div style={{ marginTop: 8 }}>
              <StoreLinkButtons storeCode={storeCode} links={links} />
            </div>
          </div>
        )}
      </Space>
    ),
  })
}

function getReleaseDecision(record: any) {
  const storeName = STORE_NAMES[record?.store_code] || record?.store_name || '商店'
  const step = String(record?.current_step || '')
  const errorMessage = String(record?.error_message || '').trim()

  if (record?.status === 'published') {
    return {
      isTerminal: true,
      tagColor: 'success',
      tagLabel: '终态：已上线',
      description: `${storeName} 已确认目标版本上线，这条发布记录可以直接收口。`,
    }
  }

  if (record?.status === 'approved') {
    return {
      isTerminal: true,
      tagColor: 'success',
      tagLabel: '终态：已通过',
      description: `${storeName} 已给出审核通过结果，当前记录按已完成处理。`,
    }
  }

  if (record?.status === 'rejected') {
    return {
      isTerminal: true,
      tagColor: 'error',
      tagLabel: '终态：已拒绝',
      description: errorMessage || `${storeName} 已明确拒绝本次版本，当前记录可以直接收口。`,
    }
  }

  if (record?.status === 'cancelled') {
    return {
      isTerminal: true,
      tagColor: 'default',
      tagLabel: '终态：已撤回',
      description: `${storeName} 这次提审已经撤回或取消，当前记录可以直接收口。`,
    }
  }

  if (record?.status === 'failed') {
    return {
      isTerminal: true,
      tagColor: 'error',
      tagLabel: '终态：执行失败',
      description: errorMessage || '后台执行已失败，当前记录按终态处理；如果需要继续，请修复问题后重新发起发布。',
    }
  }

  if (step.includes('仍返回旧版本')) {
    return {
      isTerminal: false,
      tagColor: 'warning',
      tagLabel: '进行中：待商店接收',
      description: `${storeName} 当前仍只返回旧版本，目标版本还没有正式进入商店可识别状态，先继续等待。`,
    }
  }

  if (step.includes('已接收目标版本') || step.includes('已记录目标版本')) {
    return {
      isTerminal: false,
      tagColor: 'processing',
      tagLabel: '进行中：待审核/待上线',
      description: `${storeName} 已识别到目标版本，但还没有进入最终上线状态，先保持跟踪。`,
    }
  }

  if (record?.status === 'reviewing') {
    return {
      isTerminal: false,
      tagColor: 'warning',
      tagLabel: '进行中：审核中',
      description: `${storeName} 正在审核或等待发布，当前还不能收口终态。`,
    }
  }

  if (record?.status === 'submitted') {
    return {
      isTerminal: false,
      tagColor: 'processing',
      tagLabel: '进行中：已提交',
      description: `${storeName} 已收到这次发布请求，但平台还没有给出终态结果。`,
    }
  }

  if (record?.status === 'uploading') {
    return {
      isTerminal: false,
      tagColor: 'processing',
      tagLabel: '进行中：上传中',
      description: `后台正在整理并上传 ${storeName} 所需资料。`,
    }
  }

  if (record?.status === 'pending') {
    return {
      isTerminal: false,
      tagColor: 'default',
      tagLabel: '进行中：待执行',
      description: '发布任务已经创建，正在等待后台开始执行。',
    }
  }

  return {
    isTerminal: false,
    tagColor: 'default',
    tagLabel: '进行中：待确认',
    description: `${storeName} 已返回结果，但当前仍需结合日志和商店详情继续判断。`,
  }
}

// ───── 登录页 ─────
function LoginPage({ onLogin }: { onLogin: (token: string, user: any) => void }) {
  const [form] = Form.useForm()
  const [loading, setLoading] = useState(false)
  const [isRegister, setIsRegister] = useState(false)

  const handleSubmit = async (values: any) => {
    setLoading(true)
    try {
      const endpoint = isRegister ? '/auth/register' : '/auth/login'
      const res: any = await api.post(endpoint, values)
      localStorage.setItem('token', res.data.token)
      onLogin(res.data.token, res.data.user)
      showSuccess(isRegister ? '注册成功' : '登录成功')
    } catch (e: any) {
      showError(isRegister ? '注册失败' : '登录失败', e)
    } finally { setLoading(false) }
  }

  return (
    <div style={{ minHeight: '100vh', background: 'linear-gradient(135deg, #1a1a2e 0%, #16213e 50%, #0f3460 100%)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <Card style={{ width: 420, borderRadius: 16, boxShadow: '0 20px 60px rgba(0,0,0,0.5)' }}>
        <div style={{ textAlign: 'center', marginBottom: 32 }}>
          <AndroidOutlined style={{ fontSize: 48, color: '#1677ff' }} />
          <Title level={3} style={{ margin: '8px 0 4px' }}>应用发包管理后台</Title>
          <Text type="secondary">多应用市场 · 多主体管理</Text>
        </div>
        <Form form={form} onFinish={handleSubmit} layout="vertical" size="large">
          {isRegister && (
            <Form.Item name="username" label="用户名" rules={[{ required: true }]}>
              <Input prefix={<TeamOutlined />} placeholder="请输入用户名" />
            </Form.Item>
          )}
          <Form.Item name="email" label="邮箱" rules={[{ required: true }]}>
            <Input placeholder={isRegister ? '请输入邮箱' : '邮箱或用户名'} />
          </Form.Item>
          <Form.Item name="password" label="密码" rules={[{ required: true }]}>
            <Input.Password placeholder="请输入密码" />
          </Form.Item>
          <Form.Item>
            <Button type="primary" htmlType="submit" loading={loading} block>
              {isRegister ? '注册' : '登录'}
            </Button>
          </Form.Item>
          <div style={{ textAlign: 'center' }}>
            <Button type="link" onClick={() => setIsRegister(!isRegister)}>
              {isRegister ? '已有账号？去登录' : '没有账号？去注册'}
            </Button>
          </div>
        </Form>
      </Card>
    </div>
  )
}

function StatusBadge({ status }: { status: string }) {
  const cfg = STATUS_CONFIG[status] || { color: 'default', label: status, icon: null }
  return <Tag color={cfg.color} icon={cfg.icon}>{cfg.label}</Tag>
}

function StoreStatusRow({ statuses }: { statuses: any[] }) {
  const stores = ['huawei', 'xiaomi', 'oppo', 'vivo']
  return (
    <Space size={4}>
      {stores.map(code => {
        const s = statuses?.find((x: any) => x.store_code === code)
        const status = s?.status || 'not_submitted'
        const cfg = STATUS_CONFIG[status] || STATUS_CONFIG.not_submitted
        return (
          <Tag key={code} color={cfg.color} style={{ fontSize: 11, padding: '0 6px' }}>
            {STORE_NAMES[code]} {cfg.label}
          </Tag>
        )
      })}
    </Space>
  )
}

// ───── 仪表盘 ─────
function Dashboard({ onNavigate }: { onNavigate: (page: string) => void }) {
  const [stats, setStats] = useState<any>(null)
  const [loading, setLoading] = useState(true)
  const [detailModal, setDetailModal] = useState<{ open: boolean; record?: any; logs?: any[]; loading?: boolean }>({ open: false })

  useEffect(() => {
    api.get('/stats')
      .then((r: any) => { setStats(r.data); setLoading(false) })
      .catch((e: any) => {
        setLoading(false)
        showError('加载系统概览失败', e)
      })
  }, [])

  if (loading) return <Spin style={{ margin: 40 }} />

  const handleViewReleaseDetail = async (record: any) => {
    setDetailModal({ open: true, record, logs: [], loading: true })
    try {
      const [detailRes, logRes]: any = await Promise.all([
        api.get(`/releases/${record.id}`),
        api.get(`/releases/${record.id}/logs`)
      ])
      setDetailModal({ open: true, record: detailRes.data, logs: logRes.data, loading: false })
    } catch (e: any) {
      setDetailModal({ open: true, record, logs: [], loading: false })
      showError('加载发布详情失败', e)
    }
  }

  const detailDecision = detailModal.record ? getReleaseDecision(detailModal.record) : null

  return (
    <div>
      <Title level={4} style={{ marginBottom: 24 }}>系统概览</Title>
      <Row gutter={16} style={{ marginBottom: 24 }}>
        <Col span={6}><Card hoverable onClick={() => onNavigate('apps')}><Statistic title="应用总数" value={stats?.total_apps || 0} prefix={<AppstoreOutlined />} valueStyle={{ color: '#1677ff' }} /></Card></Col>
        <Col span={6}><Card hoverable onClick={() => onNavigate('developers')}><Statistic title="开发主体" value={stats?.total_developers || 0} prefix={<TeamOutlined />} valueStyle={{ color: '#52c41a' }} /></Card></Col>
        <Col span={6}><Card hoverable onClick={() => onNavigate('releases')}><Statistic title="发布总次数" value={stats?.total_releases || 0} prefix={<CloudUploadOutlined />} valueStyle={{ color: '#fa8c16' }} /></Card></Col>
        <Col span={6}><Card><Statistic title="已上架" value={stats?.published_releases || 0} prefix={<CheckCircleOutlined />} valueStyle={{ color: '#52c41a' }} /></Card></Col>
      </Row>

      {/* 快捷操作引导 */}
      <Row gutter={16} style={{ marginBottom: 24 }}>
        <Col span={24}>
          <Card title="快速开始" size="small">
            <Steps
              size="small"
              items={[
                { title: '创建开发主体', description: '注册公司/个人主体信息', icon: <TeamOutlined /> },
                { title: '新建应用', description: '填写应用基础信息', icon: <AppstoreOutlined /> },
                { title: '配置商店密钥', description: '在「商店密钥」页填入API凭证', icon: <KeyOutlined /> },
                { title: '上传APK', description: '在应用详情中管理版本', icon: <UploadOutlined /> },
                { title: '发布上架', description: '提交到各应用商店', icon: <CloudUploadOutlined /> },
              ]}
            />
          </Card>
        </Col>
      </Row>

      <Card title="最近发布记录">
        <Table
          size="small"
          dataSource={stats?.recent_releases || []}
          rowKey="id"
          pagination={false}
          rowClassName={() => 'clickable-row'}
          onRow={(record) => ({
            onClick: () => handleViewReleaseDetail(record),
            style: { cursor: 'pointer' },
          })}
          columns={[
            { title: '应用', dataIndex: 'app_name', width: 150 },
            { title: '版本', dataIndex: 'version_name', width: 100 },
            { title: '商店', dataIndex: 'store_name', width: 120,
              render: (v: string, r: any) => <Tag color={STORE_COLORS[r.store_code]}>{v}</Tag> },
            { title: '状态', dataIndex: 'status', width: 120, render: (v: string) => <StatusBadge status={v} /> },
            {
              title: '提交时间',
              width: 180,
              render: (_: any, r: any) => formatBeijingDateTime(r.submitted_at || r.created_at),
            },
            {
              title: '操作',
              width: 120,
              render: (_: any, r: any) => (
                <Button size="small" icon={<EyeOutlined />} onClick={(e) => {
                  e.stopPropagation()
                  handleViewReleaseDetail(r)
                }}>
                  查看详情
                </Button>
              ),
            },
          ]}
        />
      </Card>

      <Modal
        title={detailModal.record ? `发布详情 #${detailModal.record.id}` : '发布详情'}
        open={detailModal.open}
        onCancel={() => setDetailModal({ open: false })}
        footer={null}
        width={960}
      >
        {detailModal.loading ? (
          <div style={{ textAlign: 'center', padding: 40 }}><Spin /></div>
        ) : !detailModal.record ? (
          <Empty description="暂无发布详情" />
        ) : (
          <div>
            <Descriptions bordered size="small" column={2}>
              <Descriptions.Item label="应用">{detailModal.record.app_name}</Descriptions.Item>
              <Descriptions.Item label="商店">{detailModal.record.store_name}</Descriptions.Item>
              <Descriptions.Item label="版本">v{detailModal.record.version_name}</Descriptions.Item>
              <Descriptions.Item label="状态"><StatusBadge status={detailModal.record.status} /></Descriptions.Item>
              <Descriptions.Item label="终态判断">
                {detailDecision ? <Tag color={detailDecision.tagColor}>{detailDecision.tagLabel}</Tag> : '-'}
              </Descriptions.Item>
              <Descriptions.Item label="当前步骤">{detailModal.record.current_step || '-'}</Descriptions.Item>
              <Descriptions.Item label="提交时间">{formatBeijingDateTime(detailModal.record.submitted_at || detailModal.record.created_at)}</Descriptions.Item>
              <Descriptions.Item label="完成时间">{formatBeijingDateTime(detailModal.record.completed_at)}</Descriptions.Item>
              <Descriptions.Item label="状态解读" span={2}>{detailDecision?.description || '-'}</Descriptions.Item>
              <Descriptions.Item label="错误信息" span={2}>{detailModal.record.error_message || '-'}</Descriptions.Item>
            </Descriptions>

            <div style={{ marginTop: 16 }}>
              <Title level={5}>执行日志</Title>
              <Table
                size="small"
                rowKey="id"
                pagination={false}
                dataSource={detailModal.logs || []}
                locale={{ emptyText: '暂无日志' }}
                columns={[
                  { title: '时间', dataIndex: 'created_at', width: 180, render: (v: string) => formatBeijingDateTime(v) },
                  { title: '级别', dataIndex: 'log_level', width: 90, render: (v: string) => <Tag color={v === 'error' ? 'error' : v === 'warn' ? 'warning' : 'blue'}>{v}</Tag> },
                  { title: '步骤', dataIndex: 'step', width: 140 },
                  { title: '说明', dataIndex: 'message' },
                ]}
              />
            </div>
          </div>
        )}
      </Modal>
    </div>
  )
}

// ───── 开发主体管理 ─────
function DevelopersPage() {
  const [list, setList] = useState<any[]>([])
  const [loading, setLoading] = useState(false)
  const [modal, setModal] = useState<{ open: boolean; record?: any }>({ open: false })
  const [form] = Form.useForm()

  const load = useCallback(async () => {
    setLoading(true)
    const r: any = await api.get('/developers')
    setList(r.data)
    setLoading(false)
  }, [])

  useEffect(() => { load() }, [load])

  const handleSave = async (values: any) => {
    try {
      if (modal.record) {
        await api.put(`/developers/${modal.record.id}`, values)
      } else {
        await api.post('/developers', values)
      }
      showSuccess('保存成功')
      setModal({ open: false })
      load()
    } catch (e: any) {
      showError('保存主体失败', e)
    }
  }

  const handleDelete = async (id: number) => {
    try {
      await api.delete(`/developers/${id}`)
      showSuccess('删除成功')
      load()
    } catch (e: any) {
      showError('删除主体失败', e)
    }
  }

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
        <Title level={4} style={{ margin: 0 }}>开发主体管理</Title>
        <Space>
          <Button icon={<ReloadOutlined />} onClick={load}>刷新</Button>
          <Button type="primary" icon={<PlusOutlined />} onClick={() => { form.resetFields(); setModal({ open: true }) }}>新建主体</Button>
        </Space>
      </div>
      <Table loading={loading} dataSource={list} rowKey="id"
        columns={[
          { title: 'ID', dataIndex: 'id', width: 60 },
          { title: '主体名称', dataIndex: 'name', render: (v, r: any) => <><Text strong>{v}</Text>{r.company_name && <Text type="secondary" style={{ marginLeft: 8 }}>({r.company_name})</Text>}</> },
          { title: '联系邮箱', dataIndex: 'email' },
          { title: '联系电话', dataIndex: 'phone' },
          { title: '法人代表', dataIndex: 'legal_person' },
          { title: '状态', dataIndex: 'status', render: (v: string) => <Tag color={v === 'active' ? 'success' : 'error'}>{v === 'active' ? '正常' : '停用'}</Tag> },
          { title: '创建时间', dataIndex: 'created_at', render: (v: string) => formatBeijingDate(v) },
          { title: '操作', width: 120, render: (_: any, r: any) => (
            <Space>
              <Button size="small" icon={<EditOutlined />} onClick={() => { form.setFieldsValue(r); setModal({ open: true, record: r }) }} />
              <Popconfirm title="确认删除？" onConfirm={() => handleDelete(r.id)}>
                <Button size="small" danger icon={<DeleteOutlined />} />
              </Popconfirm>
            </Space>
          )}
        ]}
      />
      <Modal title={modal.record ? '编辑主体' : '新建主体'} open={modal.open} onCancel={() => setModal({ open: false })} footer={null} width={600}>
        <Form form={form} layout="vertical" onFinish={handleSave}>
          <Row gutter={16}>
            <Col span={12}><Form.Item name="name" label="主体名称" rules={[{ required: true }]}><Input /></Form.Item></Col>
            <Col span={12}><Form.Item name="company_name" label="公司全称"><Input /></Form.Item></Col>
            <Col span={12}><Form.Item name="email" label="联系邮箱"><Input /></Form.Item></Col>
            <Col span={12}><Form.Item name="phone" label="联系电话"><Input /></Form.Item></Col>
            <Col span={12}><Form.Item name="legal_person" label="法人代表"><Input /></Form.Item></Col>
            <Col span={12}><Form.Item name="business_license" label="营业执照号"><Input /></Form.Item></Col>
            <Col span={12}><Form.Item name="website" label="官网"><Input placeholder="https://" /></Form.Item></Col>
            <Col span={12}><Form.Item name="status" label="状态" initialValue="active">
              <Select><Option value="active">正常</Option><Option value="suspended">停用</Option></Select>
            </Form.Item></Col>
            <Col span={24}><Form.Item name="notes" label="备注"><Input.TextArea rows={2} /></Form.Item></Col>
          </Row>
          <div style={{ textAlign: 'right' }}>
            <Space>
              <Button onClick={() => setModal({ open: false })}>取消</Button>
              <Button type="primary" htmlType="submit">保存</Button>
            </Space>
          </div>
        </Form>
      </Modal>
    </div>
  )
}

// ───── 商店凭证字段组件 ─────
function StoreCredFields({ storeCode }: { storeCode: string }) {
  if (storeCode === 'xiaomi') return (
    <Row gutter={16}>
      <Col span={24}>
        <Alert type="info" showIcon style={{ marginBottom: 16 }}
          message="小米开发者平台 API 认证"
          description="当前对接按官方文档使用：开发者登录邮箱 + 访问私钥 + 平台分配的公钥/证书。系统会自动生成 SIG 明文并使用公钥加密。" />
      </Col>
      <Col span={12}><Form.Item name="xiaomi_username" label="开发者账号邮箱" rules={[{ required: true }]} extra="小米开放平台登录邮箱，对应文档中的 userName"><Input placeholder="developer@example.com" /></Form.Item></Col>
      <Col span={12}><Form.Item name="xiaomi_api_key" label="兼容字段（可选）" extra="旧版项目遗留字段，真实发布流程不会使用"><Input placeholder="可留空" /></Form.Item></Col>
      <Col span={24}><Form.Item name="xiaomi_private_key" label="访问私钥" rules={[{ required: true }]} extra="在小米开放平台 API 管理页面生成的访问私钥，不是登录密码"><Input.TextArea rows={5} placeholder="填入小米 API 访问私钥" /></Form.Item></Col>
      <Col span={24}><Form.Item name="xiaomi_public_key" label="平台公钥 / X.509 证书" rules={[{ required: true }]} extra="用于加密 SIG 明文，粘贴平台页面展示的完整公钥或证书内容"><Input.TextArea rows={7} placeholder="-----BEGIN CERTIFICATE-----\n...\n-----END CERTIFICATE-----" /></Form.Item></Col>
    </Row>
  )
  if (storeCode === 'oppo') return (
    <Row gutter={16}>
      <Col span={24}>
        <Alert type="info" showIcon style={{ marginBottom: 16 }}
          message="OPPO 开放平台 OAuth 认证"
          description="系统会自动获取 48 小时有效的 Access Token，并按 OPPO 官方 HmacSHA256 规则对请求签名。" />
      </Col>
      <Col span={12}><Form.Item name="oppo_client_id" label="Client ID" rules={[{ required: true }]} extra="OAuth应用的客户端ID"><Input placeholder="请输入 Client ID" /></Form.Item></Col>
      <Col span={12}><Form.Item name="oppo_client_secret" label="Client Secret" rules={[{ required: true }]}><Input.Password placeholder="请输入 Client Secret" /></Form.Item></Col>
      <Col span={12}><Form.Item name="oppo_app_id" label="应用 ID" extra="OPPO平台中该应用的 App ID"><Input placeholder="请输入应用ID" /></Form.Item></Col>
      <Col span={12}><Form.Item name="oppo_access_token" label="当前 Access Token" extra="可留空，系统会自动获取和续期"><Input.Password placeholder="留空则自动拉取" /></Form.Item></Col>
    </Row>
  )
  if (storeCode === 'huawei') return (
    <Row gutter={16}>
      <Col span={24}>
        <Alert type="info" showIcon style={{ marginBottom: 16 }}
          message="华为开发者联盟 AppGallery Connect 认证"
          description="登录 AppGallery Connect → 「用户与访问」→「API 客户端」中创建并获取 Client ID 和 Client Secret；应用 ID 可留空，系统也可以按包名自动查询。" />
      </Col>
      <Col span={12}><Form.Item name="huawei_client_id" label="Client ID" rules={[{ required: true }]} extra="AGConnect API客户端ID"><Input placeholder="请输入 Client ID" /></Form.Item></Col>
      <Col span={12}><Form.Item name="huawei_client_secret" label="Client Secret" rules={[{ required: true }]}><Input.Password placeholder="请输入 Client Secret" /></Form.Item></Col>
      <Col span={12}><Form.Item name="huawei_app_id" label="应用 ID" extra="可选，留空时系统会按包名自动查询"><Input placeholder="请输入应用ID" /></Form.Item></Col>
    </Row>
  )
  if (storeCode === 'vivo') return (
    <Row gutter={16}>
      <Col span={24}>
        <Alert type="info" showIcon style={{ marginBottom: 16 }}
          message="vivo 开放平台认证"
          description="在 vivo 开放平台（dev.vivo.com.cn）申请「API 接口传包」能力后，使用平台分配的 access_key 和 accessSecret，不是应用基本信息里的普通 App Key。" />
      </Col>
      <Col span={12}><Form.Item name="vivo_app_key" label="access_key" rules={[{ required: true }]} extra="API 传包服务分配的 access_key"><Input placeholder="请输入 access_key" /></Form.Item></Col>
      <Col span={12}><Form.Item name="vivo_app_secret" label="accessSecret" rules={[{ required: true }]} extra="API 传包服务分配的 accessSecret"><Input.Password placeholder="请输入 accessSecret" /></Form.Item></Col>
      <Col span={12}><Form.Item name="vivo_app_id" label="应用 ID" extra="可选，当前更新流程按包名识别应用"><Input placeholder="请输入应用ID" /></Form.Item></Col>
    </Row>
  )
  return null
}

// ───── 商店差异化配置字段 ─────
function StoreConfigFields({ storeCode }: { storeCode: string }) {
  if (storeCode === 'xiaomi') return (
    <Row gutter={16}>
      <Col span={12}>
        <Form.Item name="xiaomi_synchro_type" label="更新类型" initialValue={1}>
          <Select>
            <Option value={0}>新增应用（首次发布）</Option>
            <Option value={1}>更新包（APK版本更新）</Option>
            <Option value={2}>内容更新（仅修改描述等）</Option>
          </Select>
        </Form.Item>
      </Col>
      <Col span={12}>
        <Form.Item name="xiaomi_suitable_type" label="适用设备" initialValue={0}>
          <Select>
            <Option value={0}>仅手机</Option>
            <Option value={1}>仅平板</Option>
            <Option value={2}>手机 + 平板</Option>
          </Select>
        </Form.Item>
      </Col>
      <Col span={24}>
        <Form.Item name="xiaomi_keywords" label="搜索关键词" extra="多个关键词用空格分隔，如：工具 效率 办公">
          <Input placeholder="关键词1 关键词2 关键词3" />
        </Form.Item>
      </Col>
      <Col span={12}>
        <Form.Item name="xiaomi_online_time" label="定时上线时间" extra="留空则审核通过后立即上线（Unix时间戳，毫秒）">
          <Input type="number" placeholder="如：1714060800000" />
        </Form.Item>
      </Col>
      <Col span={24}>
        <Form.Item name="xiaomi_test_account" label="测试账号（JSON格式）"
          extra='如留空，系统会自动把应用基础信息中的通用测试账号转换成小米要求的 JSON；也可在这里单独覆盖。'>
          <Input.TextArea rows={3} placeholder='{"zh_CN":{"login_type":1,"account":"","password":""}}' />
        </Form.Item>
      </Col>
    </Row>
  )
  if (storeCode === 'oppo') return (
    <Row gutter={16}>
      <Col span={12}><Form.Item name="oppo_second_category" label="二级分类 ID"><Input placeholder="如：78" /></Form.Item></Col>
      <Col span={12}><Form.Item name="oppo_third_category" label="三级分类 ID"><Input placeholder="如：6687" /></Form.Item></Col>
      <Col span={12}><Form.Item name="oppo_online_type" label="发布方式" initialValue={1}>
        <Select>
          <Option value={1}>审核通过后立即发布</Option>
          <Option value={2}>定时发布</Option>
        </Select>
      </Form.Item></Col>
      <Col span={12}><Form.Item name="oppo_scheduled_time" label="定时发布时间" extra="仅在定时发布时生效，格式建议：2026-03-26 18:00:00"><Input placeholder="2026-03-26 18:00:00" /></Form.Item></Col>
      <Col span={12}><Form.Item name="oppo_age_level" label="年龄分级" initialValue={3}>
        <Select>
          <Option value={3}>3+</Option>
          <Option value={7}>7+</Option>
          <Option value={12}>12+</Option>
          <Option value={16}>16+</Option>
          <Option value={18}>18+</Option>
        </Select>
      </Form.Item></Col>
      <Col span={12}><Form.Item name="oppo_adaptive_equipment" label="设备适配" initialValue={4}>
        <Select>
          <Option value={4}>手机</Option>
          <Option value={5}>平板</Option>
          <Option value={6}>手机 + 平板</Option>
        </Select>
      </Form.Item></Col>
      <Col span={12}><Form.Item name="oppo_adaptive_type" label="适配方式" extra="仅当设备适配为平板或手机+平板时再填写；仅手机请留空"><Select allowClear placeholder="可选">
        <Option value={1}>横竖屏自适应</Option>
        <Option value={2}>平行视窗</Option>
      </Select></Form.Item></Col>
      <Col span={12}><Form.Item name="oppo_tags" label="应用标签" extra="仅作内部备注，不会直接提交到官方接口"><Input placeholder="工具,效率,办公" /></Form.Item></Col>
      <Col span={24}><Form.Item name="oppo_copyright_url" label="软件版权证明 URL" extra="如果没有在下方素材区上传版权证明文件，也可以在这里填写可直接访问的证明文件地址"><Input placeholder="https://..." /></Form.Item></Col>
      <Col span={24}><Form.Item name="oppo_test_desc" label="测试附加说明" extra="留空时，系统会自动用应用基础信息中的通用测试账号、登录路径和补充说明拼出 OPPO 所需测试说明；也可以在这里单独覆盖"><Input.TextArea rows={3} placeholder="请填写审核需要的测试说明、账号路径、特殊权限说明等" /></Form.Item></Col>
      <Col span={12}><Form.Item name="auto_publish" label="审核通过后自动发布" valuePropName="checked"><Switch /></Form.Item></Col>
    </Row>
  )
  if (storeCode === 'huawei') return (
    <Row gutter={16}>
      <Col span={24}>
        <Alert
          type="info"
          showIcon
          style={{ marginBottom: 16 }}
          message="华为当前没有独立测试账号入参"
          description="应用基础信息里录入的通用测试账号会被系统保存，供团队统一维护；但当前华为公开更新接口没有单独的测试账号字段，因此不会自动提交到华为更新接口。"
        />
      </Col>
      <Col span={12}><Form.Item name="huawei_release_lang" label="版本说明语言" initialValue="zh-CN" extra="用于提交本次更新说明，默认中文简体"><Input placeholder="zh-CN / en-US" /></Form.Item></Col>
      <Col span={12}><Form.Item name="huawei_release_time" label="定时发布时间" extra="可选，格式示例：2026-03-26T18:00:00+0800"><Input placeholder="2026-03-26T18:00:00+0800" /></Form.Item></Col>
      <Col span={24}><Form.Item name="huawei_publish_country" label="发布国家/地区" extra="可选，多个国家用英文逗号分隔，例如：CN,HK,MO"><Input placeholder="CN,HK,MO" /></Form.Item></Col>
      <Col span={12}><Form.Item name="auto_publish" label="审核通过后自动发布" valuePropName="checked"><Switch /></Form.Item></Col>
    </Row>
  )
  if (storeCode === 'vivo') return (
    <Row gutter={16}>
      <Col span={12}><Form.Item name="vivo_online_type" label="上架方式" initialValue={1}>
        <Select>
          <Option value={1}>审核通过后立即上架</Option>
          <Option value={2}>定时上架</Option>
        </Select>
      </Form.Item></Col>
      <Col span={12}><Form.Item name="vivo_scheduled_time" label="定时上架时间" extra="仅定时上架时填写，格式：2026-03-26 18:00:00"><Input placeholder="2026-03-26 18:00:00" /></Form.Item></Col>
      <Col span={12}><Form.Item name="vivo_compatible_device" label="兼容设备" initialValue={1}>
        <Select>
          <Option value={1}>手机</Option>
          <Option value={2}>手机 + 平板</Option>
          <Option value={3}>平板</Option>
        </Select>
      </Form.Item></Col>
      <Col span={12}><Form.Item name="vivo_rate_age" label="年龄分级">
        <Select allowClear placeholder="可选">
          <Option value={3}>3+</Option>
          <Option value={8}>8+</Option>
          <Option value={12}>12+</Option>
          <Option value={16}>16+</Option>
          <Option value={18}>18+</Option>
        </Select>
      </Form.Item></Col>
      <Col span={12}><Form.Item name="vivo_app_classify" label="应用一级分类 ID"><Input placeholder="如：10" /></Form.Item></Col>
      <Col span={12}><Form.Item name="vivo_sub_app_classify" label="应用二级分类 ID"><Input placeholder="如：1001" /></Form.Item></Col>
      <Col span={24}><Form.Item name="vivo_remark" label="审核留言" extra="留空时，系统会自动把应用基础信息中的通用测试账号、登录路径和补充说明拼成 vivo 审核留言；也可以在这里单独覆盖"><Input.TextArea rows={3} placeholder="请填写给 vivo 审核同学的说明" /></Form.Item></Col>
      <Col span={12}><Form.Item name="vivo_customer_service" label="对外联系方式" extra="座机电话或邮箱，例如：020-xxxxxx / support@example.com"><Input placeholder="020-xxxxxx 或 support@example.com" /></Form.Item></Col>
      <Col span={12}><Form.Item name="vivo_private_self_check" label="隐私权限自检文件 URL" extra="可直接填 http/https 地址"><Input placeholder="https://..." /></Form.Item></Col>
      <Col span={12}><Form.Item name="auto_publish" label="审核通过后自动发布" valuePropName="checked"><Switch /></Form.Item></Col>
    </Row>
  )
  return null
}

function StoreCredentialGuide({ storeCode }: { storeCode: string }) {
  const resource = STORE_RESOURCE_LINKS[storeCode]
  if (!resource) return null

  return (
    <Card
      size="small"
      style={{ marginTop: 16, background: '#fafcff', borderColor: '#d6e4ff' }}
      title={<Space><InfoCircleOutlined />获取凭证说明</Space>}
    >
      <div style={{ marginBottom: 12 }}>
        <Text type="secondary">
          推荐先在官方控制台完成开通，再回到这里录入。系统只保存当前应用对应的接口凭证，不会替你在商店平台自动创建应用。
        </Text>
      </div>
      <ol style={{ margin: 0, paddingLeft: 20 }}>
        {resource.credentialSteps.map((step) => (
          <li key={step} style={{ marginBottom: 8 }}>{step}</li>
        ))}
      </ol>
      <Divider style={{ margin: '16px 0 12px' }} />
      <Text strong style={{ display: 'block', marginBottom: 8 }}>官方入口</Text>
      <StoreLinkButtons storeCode={storeCode} links={resource.credentialLinks} />
    </Card>
  )
}

// ═══════════════════════════════════════════════
// ───── 商店密钥管理页（独立页面）─────
// ═══════════════════════════════════════════════
function StoreCredentialsPage() {
  const [apps, setApps] = useState<any[]>([])
  const [stores, setStores] = useState<any[]>([])
  const [selectedApp, setSelectedApp] = useState<any>(null)
  const [credentials, setCredentials] = useState<any[]>([])
  const [loading, setLoading] = useState(false)
  const [activeStore, setActiveStore] = useState('huawei')
  const [saving, setSaving] = useState(false)
  const [forms] = useState<Record<string, any>>({
    huawei: Form.useForm()[0],
    xiaomi: Form.useForm()[0],
    oppo: Form.useForm()[0],
    vivo: Form.useForm()[0],
  })

  const loadApps = useCallback(async () => {
    setLoading(true)
    const [appsRes, storesRes]: any = await Promise.all([api.get('/apps'), api.get('/stores')])
    setApps(appsRes.data)
    setStores(storesRes.data)
    setLoading(false)
  }, [])

  useEffect(() => { loadApps() }, [loadApps])

  const handleSelectApp = async (app: any) => {
    setSelectedApp(app)
    const r: any = await api.get(`/apps/${app.id}/store-credentials`)
    setCredentials(r.data)
    // 填充各商店表单
    stores.forEach(store => {
      const cred = r.data.find((c: any) => c.store_id === store.id) || {}
      forms[store.code]?.setFieldsValue(cred)
    })
  }

  const handleSaveCred = async (storeCode: string) => {
    if (!selectedApp) return
    const store = stores.find(s => s.code === storeCode)
    if (!store) return
    setSaving(true)
    try {
      const values = await forms[storeCode].validateFields()
      await api.put(`/apps/${selectedApp.id}/store-credentials/${store.id}`, values)
      showSuccess(`${STORE_NAMES[storeCode]} 凭证已保存`)
      const r: any = await api.get(`/apps/${selectedApp.id}/store-credentials`)
      setCredentials(r.data)
    } catch (e: any) {
      if (e?.errorFields) {
        showWarning('请先补全必填项')
      } else {
        showError(`${STORE_NAMES[storeCode]} 凭证保存失败`, e)
      }
    } finally { setSaving(false) }
  }

  // 检查某商店密钥是否已配置
  const isCredConfigured = (storeCode: string) => {
    const store = stores.find(s => s.code === storeCode)
    if (!store) return false
    const cred = credentials.find((c: any) => c.store_id === store.id)
    if (!cred) return false
    if (storeCode === 'xiaomi') return !!(cred.xiaomi_username && cred.xiaomi_private_key && cred.xiaomi_public_key)
    if (storeCode === 'oppo') return !!(cred.oppo_client_id && cred.oppo_client_secret)
    if (storeCode === 'huawei') return !!(cred.huawei_client_id && cred.huawei_client_secret)
    if (storeCode === 'vivo') return !!(cred.vivo_app_key && cred.vivo_app_secret)
    return false
  }

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
        <div>
          <Title level={4} style={{ margin: 0 }}>商店密钥管理</Title>
          <Text type="secondary">管理各应用在各应用商店的 API 凭证，用于自动化上传和状态同步</Text>
        </div>
        <Button icon={<ReloadOutlined />} onClick={loadApps}>刷新</Button>
      </div>

      <Row gutter={16}>
        {/* 左侧：应用列表 */}
        <Col span={7}>
          <Card
            title={<Space><AppstoreOutlined />选择应用</Space>}
            size="small"
            bodyStyle={{ padding: 0 }}
            style={{ height: 'calc(100vh - 220px)', overflow: 'auto' }}
          >
            {loading ? <div style={{ padding: 24, textAlign: 'center' }}><Spin /></div> :
              apps.length === 0 ? <Empty description="暂无应用" style={{ padding: 24 }} /> :
              apps.map(app => (
                <div
                  key={app.id}
                  onClick={() => handleSelectApp(app)}
                  style={{
                    padding: '12px 16px',
                    cursor: 'pointer',
                    borderBottom: '1px solid #f0f0f0',
                    background: selectedApp?.id === app.id ? '#e6f4ff' : 'transparent',
                    borderLeft: selectedApp?.id === app.id ? '3px solid #1677ff' : '3px solid transparent',
                    transition: 'all 0.2s',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    {app.icon_path
                      ? <img src={toServerUrl(app.icon_path)} style={{ width: 36, height: 36, borderRadius: 8 }} />
                      : <div style={{ width: 36, height: 36, borderRadius: 8, background: '#f0f0f0', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><AndroidOutlined style={{ color: '#91caff' }} /></div>
                    }
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontWeight: 600, fontSize: 14, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{app.name}</div>
                      <div style={{ fontSize: 11, color: '#999', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{app.package_name}</div>
                    </div>
                  </div>
                  {selectedApp?.id === app.id && credentials.length > 0 && (
                    <div style={{ marginTop: 8, display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                      {['huawei', 'xiaomi', 'oppo', 'vivo'].map(code => (
                        <Tooltip key={code} title={isCredConfigured(code) ? '已配置' : '未配置'}>
                          <Tag
                            style={{ fontSize: 10, padding: '0 4px', margin: 0 }}
                            color={isCredConfigured(code) ? STORE_COLORS[code] : 'default'}
                            icon={isCredConfigured(code) ? <CheckCircleOutlined /> : <ClockCircleOutlined />}
                          >
                            {STORE_NAMES[code]}
                          </Tag>
                        </Tooltip>
                      ))}
                    </div>
                  )}
                </div>
              ))
            }
          </Card>
        </Col>

        {/* 右侧：密钥配置表单 */}
        <Col span={17}>
          {!selectedApp ? (
            <Card style={{ height: 'calc(100vh - 220px)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <Empty
                image={<KeyOutlined style={{ fontSize: 64, color: '#d9d9d9' }} />}
                description={<Text type="secondary">← 请先从左侧选择一个应用</Text>}
              />
            </Card>
          ) : (
            <Card
              title={
                <Space>
                  <SafetyOutlined />
                  <span>{selectedApp.name}</span>
                  <Text type="secondary" style={{ fontSize: 13 }}>({selectedApp.package_name})</Text>
                  <Text type="secondary" style={{ fontSize: 12 }}>— 商店 API 凭证</Text>
                </Space>
              }
              style={{ height: 'calc(100vh - 220px)', overflow: 'auto' }}
            >
              <Tabs
                activeKey={activeStore}
                onChange={setActiveStore}
                tabPosition="left"
                style={{ minHeight: 400 }}
                items={['huawei', 'xiaomi', 'oppo', 'vivo'].map(code => ({
                  key: code,
                  label: (
                    <Space style={{ padding: '4px 0' }}>
                      <span style={{
                        display: 'inline-block', width: 8, height: 8, borderRadius: '50%',
                        background: isCredConfigured(code) ? '#52c41a' : '#d9d9d9'
                      }} />
                      <span style={{ color: STORE_COLORS[code], fontWeight: 500 }}>{STORE_NAMES[code]}</span>
                    </Space>
                  ),
                  children: (
                    <div style={{ padding: '0 16px' }}>
                      <Form form={forms[code]} layout="vertical">
                        <StoreCredFields storeCode={code} />
                        <Form.Item style={{ marginTop: 8 }}>
                          <Button
                            type="primary"
                            loading={saving}
                            icon={<KeyOutlined />}
                            onClick={() => handleSaveCred(code)}
                            style={{ background: STORE_COLORS[code], borderColor: STORE_COLORS[code] }}
                          >
                            保存 {STORE_NAMES[code]} 凭证
                          </Button>
                        </Form.Item>
                      </Form>
                      <StoreCredentialGuide storeCode={code} />
                    </div>
                  )
                }))}
              />
            </Card>
          )}
        </Col>
      </Row>
    </div>
  )
}

// ═══════════════════════════════════════════════
// ───── 应用管理（列表 + 详情页内切换）─────
// ═══════════════════════════════════════════════
function AppsPage() {
  const [list, setList] = useState<any[]>([])
  const [developers, setDevelopers] = useState<any[]>([])
  const [loading, setLoading] = useState(false)
  const [appModal, setAppModal] = useState<{ open: boolean; record?: any }>({ open: false })
  const [detailApp, setDetailApp] = useState<any>(null)  // null = 列表视图，非null = 详情视图
  const [detailViewOptions, setDetailViewOptions] = useState<{ initialTab?: string }>({})
  const [form] = Form.useForm()

  const load = useCallback(async () => {
    setLoading(true)
    const [appsRes, devRes]: any = await Promise.all([api.get('/apps'), api.get('/developers')])
    setList(appsRes.data)
    setDevelopers(devRes.data)
    setLoading(false)
  }, [])

  useEffect(() => { load() }, [load])

  const handleSave = async (values: any) => {
    try {
      if (appModal.record) {
        await api.put(`/apps/${appModal.record.id}`, values)
      } else {
        await api.post('/apps', values)
      }
      showSuccess('保存成功')
      setAppModal({ open: false })
      load()
    } catch (e: any) {
      showError('保存应用失败', e)
    }
  }

  const openDetail = async (app: any, options: { initialTab?: string } = {}) => {
    const r: any = await api.get(`/apps/${app.id}`)
    setDetailViewOptions(options)
    setDetailApp(r.data)
  }

  // 若在详情页，渲染详情视图
  if (detailApp) {
    return (
      <AppDetailView
        app={detailApp}
        initialTab={detailViewOptions.initialTab}
        onBack={() => { setDetailApp(null); setDetailViewOptions({}); load() }}
        onRefresh={async () => {
          const r: any = await api.get(`/apps/${detailApp.id}`)
          setDetailApp(r.data)
        }}
      />
    )
  }

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
        <Title level={4} style={{ margin: 0 }}>应用管理</Title>
        <Space>
          <Button icon={<ReloadOutlined />} onClick={load}>刷新</Button>
          <Button type="primary" icon={<PlusOutlined />} onClick={() => { form.resetFields(); setAppModal({ open: true }) }}>新建应用</Button>
        </Space>
      </div>
      <Table
        loading={loading}
        dataSource={list}
        rowKey="id"
        columns={[
          { title: '应用', dataIndex: 'name', render: (v, r: any) => (
            <Space>
              {r.icon_path
                ? <img src={toServerUrl(r.icon_path)} style={{ width: 36, height: 36, borderRadius: 8 }} />
                : <div style={{ width: 36, height: 36, borderRadius: 8, background: '#f0f0f0', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><AndroidOutlined style={{ color: '#91caff' }} /></div>
              }
              <div>
                <Text strong>{v}</Text>
                <br />
                <Text type="secondary" style={{ fontSize: 12 }}>{r.package_name}</Text>
              </div>
            </Space>
          )},
          { title: '开发主体', dataIndex: 'developer_name', width: 160, render: (v, r: any) => (
            <div>
              <Text>{v}</Text>
              {r.company_name && <Text type="secondary" style={{ fontSize: 12, display: 'block' }}>{r.company_name}</Text>}
            </div>
          )},
          { title: '分类', dataIndex: 'category', width: 100 },
          { title: '各商店状态', key: 'store_status', render: (_: any, r: any) => <StoreStatusRow statuses={r.store_statuses} /> },
          { title: '操作', width: 160, render: (_: any, r: any) => (
            <Space>
              <Button size="small" type="primary" icon={<EyeOutlined />} onClick={() => openDetail(r)}>详情</Button>
              <Button size="small" icon={<PlusOutlined />} onClick={() => openDetail(r, { initialTab: 'versions' })}>新建版本</Button>
              <Button size="small" icon={<EditOutlined />} onClick={() => { form.setFieldsValue(r); setAppModal({ open: true, record: r }) }} />
            </Space>
          )}
        ]}
      />

      <Modal title={appModal.record ? '编辑应用' : '新建应用'} open={appModal.open} onCancel={() => setAppModal({ open: false })} footer={null} width={820}>
        <Form form={form} layout="vertical" onFinish={handleSave}>
          <Row gutter={16}>
            <Col span={12}><Form.Item name="developer_id" label="所属主体" rules={[{ required: true }]}>
              <Select placeholder="选择开发主体">
                {developers.map(d => <Option key={d.id} value={d.id}>{d.name}{d.company_name && ` (${d.company_name})`}</Option>)}
              </Select>
            </Form.Item></Col>
            <Col span={12}><Form.Item name="name" label="应用名称" rules={[{ required: true }]}><Input /></Form.Item></Col>
            <Col span={12}><Form.Item name="package_name" label="包名 (Package Name)" rules={[{ required: true }]} extra="如：com.example.myapp"><Input disabled={!!appModal.record} /></Form.Item></Col>
            <Col span={12}><Form.Item name="category" label="应用分类"><Input placeholder="如：工具、社交、娱乐" /></Form.Item></Col>
            <Col span={24}><Form.Item name="brief_description" label="一句话简介"><Input maxLength={50} showCount /></Form.Item></Col>
            <Col span={24}><Form.Item name="description" label="详细描述"><Input.TextArea rows={3} /></Form.Item></Col>
            <Col span={12}><Form.Item name="privacy_policy_url" label="隐私政策链接"><Input placeholder="https://" /></Form.Item></Col>
            <Col span={12}><Form.Item name="support_url" label="客服支持链接"><Input placeholder="https://" /></Form.Item></Col>
            <Col span={12}><Form.Item name="content_rating" label="内容分级" initialValue="general">
              <Select><Option value="general">全年龄</Option><Option value="teenager">青少年</Option><Option value="adult">成人</Option></Select>
            </Form.Item></Col>
            <Col span={12}><Form.Item name="device_compatibility" label="设备兼容性" initialValue="phone">
              <Select><Option value="phone">仅手机</Option><Option value="tablet">仅平板</Option><Option value="both">手机+平板</Option></Select>
            </Form.Item></Col>
            <Col span={8}><Form.Item name="min_android_version" label="最低Android版本" initialValue={21}><Input type="number" /></Form.Item></Col>
            <Col span={8}><Form.Item name="target_android_version" label="目标Android版本" initialValue={34}><Input type="number" /></Form.Item></Col>
            <Col span={8}><Form.Item name="has_advertising" label="包含广告" valuePropName="checked"><Switch /></Form.Item></Col>
            <Col span={24}>
              <Divider orientation="left" style={{ margin: '8px 0 16px' }}>审核测试账号（一次录入，多商店复用）</Divider>
              <Alert
                type="info"
                showIcon
                style={{ marginBottom: 16 }}
                message="推荐在这里录一次通用测试账号"
                description="系统会自动适配到小米、OPPO、vivo 的对应字段；只有某家商店有特殊要求时，再去商店差异配置里单独覆盖。"
              />
            </Col>
            <Col span={12}><Form.Item name="review_login_type" label="登录方式" initialValue={1}>
              <Select>
                <Option value={1}>账号密码</Option>
                <Option value={2}>短信验证码</Option>
              </Select>
            </Form.Item></Col>
            <Col span={12}><Form.Item name="review_account" label="测试账号"><Input placeholder="如：demo@example.com" /></Form.Item></Col>
            <Col span={12}><Form.Item name="review_password" label="测试密码"><Input placeholder="请输入测试密码" /></Form.Item></Col>
            <Col span={12}><Form.Item name="review_phone_number" label="测试手机号"><Input placeholder="如：13800000000" /></Form.Item></Col>
            <Col span={12}><Form.Item name="review_verification_code" label="验证码 / 默认口令"><Input placeholder="如：123456" /></Form.Item></Col>
            <Col span={12}><Form.Item name="review_login_path" label="登录路径"><Input placeholder="如：首页 -> 我的 -> 登录" /></Form.Item></Col>
            <Col span={24}><Form.Item name="review_notes" label="补充说明"><Input.TextArea rows={3} placeholder="填写测试环境说明、权限弹窗处理方式、需要预置的数据路径等" /></Form.Item></Col>
          </Row>
          <div style={{ textAlign: 'right' }}>
            <Space><Button onClick={() => setAppModal({ open: false })}>取消</Button><Button type="primary" htmlType="submit">保存</Button></Space>
          </div>
        </Form>
      </Modal>
    </div>
  )
}

// ═══════════════════════════════════════════════
// ───── 应用详情视图（页内，非弹窗）─────
//   包含：基础信息 | APK版本管理 | 各商店发布配置 | 各商店结果
// ═══════════════════════════════════════════════
function AppDetailView({ app, initialTab, onBack, onRefresh }: { app: any; initialTab?: string; onBack: () => void; onRefresh: () => void }) {
  const [stores, setStores] = useState<any[]>([])
  const [versions, setVersions] = useState<any[]>([])
  const [storeConfigs, setStoreConfigs] = useState<any[]>([])
  const [assets, setAssets] = useState<any[]>([])
  const [activeTab, setActiveTab] = useState(initialTab || 'versions')
  const [versionModal, setVersionModal] = useState<{ open: boolean; record?: any }>({ open: false })
  const [versionForm] = Form.useForm()
  const [versionEditForm] = Form.useForm()
  const [saving, setSaving] = useState(false)
  const [configForms] = useState<Record<string, any>>({
    huawei: Form.useForm()[0],
    xiaomi: Form.useForm()[0],
    oppo: Form.useForm()[0],
    vivo: Form.useForm()[0],
  })

  const loadVersions = useCallback(async () => {
    const r: any = await api.get(`/apps/${app.id}/versions`)
    setVersions(r.data)
  }, [app.id])

  const loadData = useCallback(async () => {
    const [storesRes, versionsRes, configsRes, assetsRes]: any = await Promise.all([
      api.get('/stores'),
      api.get(`/apps/${app.id}/versions`),
      api.get(`/apps/${app.id}/store-configs`),
      api.get(`/apps/${app.id}/assets`),
    ])
    setStores(storesRes.data)
    setVersions(versionsRes.data)
    setStoreConfigs(configsRes.data)
    setAssets(assetsRes.data)
    // 填充各商店差异配置表单
    storesRes.data.forEach((store: any) => {
      const cfg = configsRes.data.find((c: any) => c.store_id === store.id) || {}
      configForms[store.code]?.setFieldsValue(cfg)
    })
  }, [app.id])

  useEffect(() => { loadData() }, [loadData])
  useEffect(() => { setActiveTab(initialTab || 'versions') }, [app.id, initialTab])

  const handleCreateVersion = async (values: any) => {
    try {
      await api.post(`/apps/${app.id}/versions`, values)
      showSuccess('版本创建成功')
      versionForm.resetFields()
      await loadVersions()
    } catch (e: any) {
      showError('新建版本失败', e)
    }
  }

  const handleEditVersion = async (values: any) => {
    if (!versionModal.record) return
    try {
      await api.put(`/versions/${versionModal.record.id}`, values)
      showSuccess('版本信息已更新')
      setVersionModal({ open: false })
      versionEditForm.resetFields()
      await loadVersions()
    } catch (e: any) {
      showError('更新版本失败', e)
    }
  }

  const handleSaveConfig = async (storeCode: string) => {
    const store = stores.find(s => s.code === storeCode)
    if (!store) return
    setSaving(true)
    try {
      const values = await configForms[storeCode].validateFields()
      await api.put(`/apps/${app.id}/store-configs/${store.id}`, values)
      showSuccess(`${STORE_NAMES[storeCode]} 配置已保存`)
    } catch (e: any) {
      showError(`${STORE_NAMES[storeCode]} 配置保存失败`, e)
    } finally { setSaving(false) }
  }

  const refreshAssets = async () => {
    const r: any = await api.get(`/apps/${app.id}/assets`)
    setAssets(r.data)
  }

  const handleDeleteAsset = async (id: number) => {
    try {
      await api.delete(`/assets/${id}`)
      showSuccess('素材已删除')
      refreshAssets()
    } catch (e: any) {
      showError('删除素材失败', e)
    }
  }

  const refreshVersions = async () => {
    const r: any = await api.get(`/apps/${app.id}/versions`)
    setVersions(r.data)
  }

  const apkUploadProps = (versionId: number, field = 'apk', successMessage = 'APK 上传成功'): UploadProps => ({
    name: field,
    action: createUploadUrl(`/versions/${versionId}/upload-apk`),
    headers: { Authorization: `Bearer ${localStorage.getItem('token')}` },
    showUploadList: false,
    onChange(info) {
      if (info.file.status === 'done') {
        showSuccess(successMessage)
        refreshVersions()
      } else if (info.file.status === 'error') {
        showError('APK 上传失败', info.file.response?.message || '请检查文件或稍后重试')
      }
    },
  })

  const tabItems = [
    {
      key: 'versions',
      label: <Space><UploadOutlined />版本工作台</Space>,
      children: (
        <div>
          <Alert
            type="info"
            showIcon
            style={{ marginBottom: 16 }}
            message="这里是版本工作台"
            description="建议先新建草稿版本，再逐步补齐更新说明和 APK。草稿状态下支持反复替换 APK、修改更新说明；一旦提交发布，版本状态会自动转为已提交并锁定编辑。Build Code 以 APK 实际 versionCode 为准，上传后系统会自动同步。"
          />
          <Card size="small" title="快速新建草稿版本" style={{ marginBottom: 16 }}
            extra={<Text type="secondary" style={{ fontSize: 12 }}>从应用列表或详情页顶部都可以快速进入这里</Text>}>
            <Form form={versionForm} layout="inline" onFinish={handleCreateVersion}>
              <Form.Item name="version_name" rules={[{ required: true, message: '请填写版本名' }, { pattern: /^\d+(\.\d+)*$/, message: '格式如 1.0.0' }]}>
                <Input placeholder="版本名，如 1.0.0" style={{ width: 150 }} />
              </Form.Item>
              <Form.Item name="update_description" rules={[{ required: true, message: '请填写更新说明' }]}>
                <Input placeholder="更新说明（发布到小米/OPPO时必填）" style={{ width: 320 }} />
              </Form.Item>
              <Form.Item>
                <Button type="primary" htmlType="submit" icon={<PlusOutlined />}>新建版本</Button>
              </Form.Item>
            </Form>
          </Card>

          {/* 版本列表 */}
          <Table
            dataSource={versions}
            rowKey="id"
            size="small"
            pagination={false}
            locale={{ emptyText: '暂无版本，请新建' }}
            columns={[
              { title: '版本名', dataIndex: 'version_name', width: 100,
                render: (v: string) => <Tag color="blue">v{v}</Tag> },
              { title: 'Build Code', dataIndex: 'version_code', width: 90,
                render: (v: number) => <Text type="secondary" style={{ fontSize: 12 }}>#{v}</Text> },
              {
                title: <Space><UploadOutlined /><span>64位 APK</span><Tag color="red" style={{ fontSize: 10, padding: '0 4px' }}>必传</Tag></Space>,
                dataIndex: 'apk_path_64', width: 180,
                render: (v: string, r: any) => (
                  <Space direction="vertical" size={4}>
                    {v ? (
                      <Space>
                        <CheckCircleOutlined style={{ color: '#52c41a' }} />
                        <Text type="secondary" style={{ fontSize: 12 }}>
                          {r.apk_size_64 ? Math.round(r.apk_size_64 / 1024 / 1024) + ' MB' : '已上传'}
                        </Text>
                      </Space>
                    ) : (
                      <Text type="secondary" style={{ fontSize: 12 }}>未上传</Text>
                    )}
                    {r.status === 'draft' ? (
                      <Upload {...apkUploadProps(r.id, 'apk_64', v ? '64位 APK 已替换' : '64位 APK 上传成功')}>
                        <Button size="small" icon={<UploadOutlined />} type={v ? 'default' : 'primary'} danger={!v}>
                          {v ? '更换 64位 APK' : '上传 64位 APK'}
                        </Button>
                      </Upload>
                    ) : null}
                  </Space>
                )
              },
              {
                title: <Space><UploadOutlined /><span>32位 APK</span><Tag style={{ fontSize: 10, padding: '0 4px' }}>可选</Tag></Space>,
                dataIndex: 'apk_path', width: 180,
                render: (v: string, r: any) => (
                  <Space direction="vertical" size={4}>
                    {v ? (
                      <Space>
                        <CheckCircleOutlined style={{ color: '#52c41a' }} />
                        <Text type="secondary" style={{ fontSize: 12 }}>
                          {r.apk_size ? Math.round(r.apk_size / 1024 / 1024) + ' MB' : '已上传'}
                        </Text>
                      </Space>
                    ) : (
                      <Text type="secondary" style={{ fontSize: 12 }}>未上传</Text>
                    )}
                    {r.status === 'draft' ? (
                      <Upload {...apkUploadProps(r.id, 'apk', v ? '32位 APK 已替换' : '32位 APK 上传成功')}>
                        <Button size="small" icon={<UploadOutlined />} type={v ? 'default' : 'dashed'}>
                          {v ? '更换 32位 APK' : '上传 32位 APK'}
                        </Button>
                      </Upload>
                    ) : null}
                  </Space>
                )
              },
              { title: '更新说明', dataIndex: 'update_description', ellipsis: true },
              { title: '状态', dataIndex: 'status', width: 90,
                render: (v: string) => <StatusBadge status={v} /> },
              { title: '创建时间', dataIndex: 'created_at', width: 110,
                render: (v: string) => formatBeijingDate(v) },
              {
                title: '操作',
                width: 160,
                render: (_: any, r: any) => (
                  r.status === 'draft' ? (
                    <Button
                      size="small"
                      icon={<EditOutlined />}
                      onClick={() => {
                        versionEditForm.setFieldsValue({
                          version_name: r.version_name,
                          update_description: r.update_description,
                        })
                        setVersionModal({ open: true, record: r })
                      }}
                    >
                      编辑草稿
                    </Button>
                  ) : (
                    <Text type="secondary" style={{ fontSize: 12 }}>已提交后锁定</Text>
                  )
                )
              },
            ]}
          />
        </div>
      )
    },
    {
      key: 'assets',
      label: <Space><InboxOutlined />素材资源</Space>,
      children: (
        <div>
          <Alert
            type="info"
            showIcon
            style={{ marginBottom: 16 }}
            message="华为、小米、OPPO、vivo 真实发布都依赖素材资源"
            description="建议至少维护 1 张图标、3 张手机截图；如果要覆盖平板场景，可继续上传平板截图。图标上传后，后台会保留 1024x1024 母版，并自动生成适配小米、OPPO、vivo 的发布图标；截图在发布到 OPPO、vivo 时也会自动派生为合规尺寸；若未上传则尽量回退到商店当前资料；软件版权证明也可以在这里直接上传。"
          />

          <Row gutter={16}>
            <Col span={8}>
              <Card
                size="small"
                title="应用图标"
                extra={
                  <Upload
                    name="icon"
                    action={createUploadUrl(`/apps/${app.id}/icon`)}
                    headers={{ Authorization: `Bearer ${localStorage.getItem('token')}` }}
                    showUploadList={false}
                    accept=".png,.jpg,.jpeg,.webp"
                    onChange={async info => {
                      if (info.file.status === 'done') {
                        showSuccess('图标上传成功')
                        await onRefresh()
                      } else if (info.file.status === 'error') {
                        showError('图标上传失败', info.file.response?.message || '请检查图片格式后重试')
                      }
                    }}
                  >
                    <Button size="small" icon={<UploadOutlined />}>上传图标</Button>
                  </Upload>
                }
              >
                <Alert
                  type="info"
                  showIcon
                  style={{ marginBottom: 16 }}
                  message="上传一次原图，后台自动派生商店版图标"
                  description="建议上传不小于 1024x1024 的 PNG。系统会自动生成方形标准图标，并在发布到不同商店时按对应规格输出；其中 vivo 会自动压缩到 50KB 内。"
                />
                <div style={{ textAlign: 'center' }}>
                  {app.icon_path ? (
                    <img src={toServerUrl(app.icon_path)} style={{ width: 128, height: 128, borderRadius: 24, objectFit: 'cover' }} />
                  ) : (
                    <Empty description="尚未上传图标" image={Empty.PRESENTED_IMAGE_SIMPLE} />
                  )}
                </div>
              </Card>
            </Col>

            <Col span={16}>
              <Card
                size="small"
                title={`手机截图 (${assets.filter((item: any) => item.asset_type === 'screenshot_phone').length})`}
                extra={
                  <Upload
                    name="file"
                    action={createUploadUrl(`/apps/${app.id}/assets`)}
                    headers={{ Authorization: `Bearer ${localStorage.getItem('token')}` }}
                    data={{ asset_type: 'screenshot_phone' }}
                    showUploadList={false}
                    accept=".png,.jpg,.jpeg,.webp"
                    multiple
                    onChange={info => {
                      if (info.file.status === 'done') {
                        showSuccess('手机截图上传成功')
                        refreshAssets()
                      } else if (info.file.status === 'error') {
                        showError('手机截图上传失败', info.file.response?.message || '请检查图片格式后重试')
                      }
                    }}
                  >
                    <Button size="small" icon={<UploadOutlined />}>上传手机截图</Button>
                  </Upload>
                }
              >
                <Alert
                  type="info"
                  showIcon
                  style={{ marginBottom: 16 }}
                  message="后台会自动生成 OPPO / vivo 合规截图"
                  description="建议继续上传原始高质量截图即可。发布到 OPPO、vivo 时，系统会自动派生为 1080x1920 JPG，其中 OPPO 压到单张 1MB 内，vivo 压到单张 2MB 内。"
                />
                <Row gutter={[12, 12]}>
                  {assets.filter((item: any) => item.asset_type === 'screenshot_phone').length === 0 ? (
                    <Col span={24}><Empty description="暂无手机截图" image={Empty.PRESENTED_IMAGE_SIMPLE} /></Col>
                  ) : assets.filter((item: any) => item.asset_type === 'screenshot_phone').map((item: any) => (
                    <Col span={8} key={item.id}>
                      <Card
                        size="small"
                        cover={<img src={toServerUrl(item.file_path)} style={{ height: 180, objectFit: 'cover' }} />}
                        actions={[
                          <Popconfirm title="确认删除该素材？" onConfirm={() => handleDeleteAsset(item.id)}><DeleteOutlined key="delete" /></Popconfirm>
                        ]}
                      >
                        <Text type="secondary" style={{ fontSize: 12 }}>{item.file_name}</Text>
                      </Card>
                    </Col>
                  ))}
                </Row>
              </Card>
            </Col>
          </Row>

          <Card
            size="small"
            title={`平板截图 (${assets.filter((item: any) => item.asset_type === 'screenshot_tablet').length})`}
            style={{ marginTop: 16 }}
            extra={
              <Upload
                name="file"
                action={createUploadUrl(`/apps/${app.id}/assets`)}
                headers={{ Authorization: `Bearer ${localStorage.getItem('token')}` }}
                data={{ asset_type: 'screenshot_tablet' }}
                showUploadList={false}
                accept=".png,.jpg,.jpeg,.webp"
                multiple
                onChange={info => {
                  if (info.file.status === 'done') {
                    showSuccess('平板截图上传成功')
                    refreshAssets()
                  } else if (info.file.status === 'error') {
                    showError('平板截图上传失败', info.file.response?.message || '请检查图片格式后重试')
                  }
                }}
              >
                <Button size="small" icon={<UploadOutlined />}>上传平板截图</Button>
              </Upload>
            }
          >
            <Alert
              type="info"
              showIcon
              style={{ marginBottom: 16 }}
              message="后台会自动生成 OPPO / vivo 横版合规截图"
              description="发布到 OPPO、vivo 时，系统会自动派生为 1915x1080 JPG，用于平板或横版场景。"
            />
            <Row gutter={[12, 12]}>
              {assets.filter((item: any) => item.asset_type === 'screenshot_tablet').length === 0 ? (
                <Col span={24}><Empty description="暂无平板截图" image={Empty.PRESENTED_IMAGE_SIMPLE} /></Col>
              ) : assets.filter((item: any) => item.asset_type === 'screenshot_tablet').map((item: any) => (
                <Col span={6} key={item.id}>
                  <Card
                    size="small"
                    cover={<img src={toServerUrl(item.file_path)} style={{ height: 150, objectFit: 'cover' }} />}
                    actions={[
                      <Popconfirm title="确认删除该素材？" onConfirm={() => handleDeleteAsset(item.id)}><DeleteOutlined key="delete" /></Popconfirm>
                    ]}
                  >
                    <Text type="secondary" style={{ fontSize: 12 }}>{item.file_name}</Text>
                  </Card>
                </Col>
              ))}
            </Row>
          </Card>

          <Card
            size="small"
            title={`OPPO 软件版权证明 (${assets.filter((item: any) => item.asset_type === 'oppo_copyright').length})`}
            style={{ marginTop: 16 }}
            extra={
              <Upload
                name="file"
                action={createUploadUrl(`/apps/${app.id}/assets`)}
                headers={{ Authorization: `Bearer ${localStorage.getItem('token')}` }}
                data={{ asset_type: 'oppo_copyright' }}
                showUploadList={false}
                accept=".pdf,.jpg,.jpeg,.png,.zip,.rar"
                onChange={info => {
                  if (info.file.status === 'done') {
                    showSuccess('OPPO 软件版权证明上传成功')
                    refreshAssets()
                  } else if (info.file.status === 'error') {
                    showError('OPPO 软件版权证明上传失败', info.file.response?.message || '请检查文件后重试')
                  }
                }}
              >
                <Button size="small" icon={<UploadOutlined />}>上传版权证明</Button>
              </Upload>
            }
          >
            <Alert
              type="info"
              showIcon
              style={{ marginBottom: 16 }}
              message="发布到 OPPO 时，系统会优先取这里最新上传的版权证明文件"
              description="如果这里为空，则会尝试使用 OPPO 商店现有资料，或者使用「商店差异配置」里的软件版权证明 URL。"
            />
            <Row gutter={[12, 12]}>
              {assets.filter((item: any) => item.asset_type === 'oppo_copyright').length === 0 ? (
                <Col span={24}><Empty description="暂无版权证明文件" image={Empty.PRESENTED_IMAGE_SIMPLE} /></Col>
              ) : assets.filter((item: any) => item.asset_type === 'oppo_copyright').map((item: any) => (
                <Col span={12} key={item.id}>
                  <Card
                    size="small"
                    actions={[
                      <a key="preview" href={toServerUrl(item.file_path)} target="_blank" rel="noreferrer">查看文件</a>,
                      <Popconfirm title="确认删除该素材？" onConfirm={() => handleDeleteAsset(item.id)}><DeleteOutlined key="delete" /></Popconfirm>
                    ]}
                  >
                    <Text strong>{item.file_name}</Text>
                    <br />
                    <Text type="secondary" style={{ fontSize: 12 }}>
                      {item.file_size ? `${Math.max(1, Math.round(item.file_size / 1024))} KB` : '未知大小'}
                    </Text>
                  </Card>
                </Col>
              ))}
            </Row>
          </Card>

          <Card
            size="small"
            title={`vivo 版权证明 (${assets.filter((item: any) => item.asset_type === 'vivo_copyright').length})`}
            style={{ marginTop: 16 }}
            extra={
              <Upload
                name="file"
                action={createUploadUrl(`/apps/${app.id}/assets`)}
                headers={{ Authorization: `Bearer ${localStorage.getItem('token')}` }}
                data={{ asset_type: 'vivo_copyright' }}
                showUploadList={false}
                accept=".jpg,.jpeg,.png"
                multiple
                onChange={info => {
                  if (info.file.status === 'done') {
                    showSuccess('vivo 版权证明上传成功')
                    refreshAssets()
                  } else if (info.file.status === 'error') {
                    showError('vivo 版权证明上传失败', info.file.response?.message || '请检查文件后重试')
                  }
                }}
              >
                <Button size="small" icon={<UploadOutlined />}>上传版权证明</Button>
              </Upload>
            }
          >
            <Alert
              type="info"
              showIcon
              style={{ marginBottom: 16 }}
              message="发布到 vivo 时，系统会优先上传这里的版权证明"
              description="请上传 JPG/PNG 格式的软件著作权证明图片，单张建议控制在 2MB 内。"
            />
            <Row gutter={[12, 12]}>
              {assets.filter((item: any) => item.asset_type === 'vivo_copyright').length === 0 ? (
                <Col span={24}><Empty description="暂无 vivo 版权证明" image={Empty.PRESENTED_IMAGE_SIMPLE} /></Col>
              ) : assets.filter((item: any) => item.asset_type === 'vivo_copyright').map((item: any) => (
                <Col span={12} key={item.id}>
                  <Card
                    size="small"
                    actions={[
                      <a key="preview" href={toServerUrl(item.file_path)} target="_blank" rel="noreferrer">查看文件</a>,
                      <Popconfirm title="确认删除该素材？" onConfirm={() => handleDeleteAsset(item.id)}><DeleteOutlined key="delete" /></Popconfirm>
                    ]}
                  >
                    <Text strong>{item.file_name}</Text>
                    <br />
                    <Text type="secondary" style={{ fontSize: 12 }}>
                      {item.file_size ? `${Math.max(1, Math.round(item.file_size / 1024))} KB` : '未知大小'}
                    </Text>
                  </Card>
                </Col>
              ))}
            </Row>
          </Card>
        </div>
      )
    },
    {
      key: 'store_config',
      label: <Space><SettingOutlined />商店差异配置</Space>,
      children: (
        <div>
          <Alert
            type="info"
            showIcon
            style={{ marginBottom: 16 }}
            message="在此配置各商店的差异化发布参数。华为、小米、OPPO、vivo 都已接入真实发布。"
            description="华为、小米、OPPO、vivo 都支持后台刷新更新结果；其中小米基于官方包查询接口推断版本接收和上线状态，OPPO 会同时查询任务状态与审核状态，华为和 vivo 会读取官方应用详情中的版本状态字段。"
          />
          <Tabs
            tabPosition="left"
            items={['huawei', 'xiaomi', 'oppo', 'vivo'].map(code => ({
              key: code,
              label: <span style={{ color: STORE_COLORS[code], fontWeight: 500 }}>{STORE_NAMES[code]}</span>,
              children: (
                <div style={{ padding: '0 16px' }}>
                  <Form form={configForms[code]} layout="vertical">
                    <StoreConfigFields storeCode={code} />
                    <Form.Item style={{ marginTop: 8 }}>
                      <Button
                        type="primary"
                        loading={saving}
                        icon={<SettingOutlined />}
                        onClick={() => handleSaveConfig(code)}
                        style={{ background: STORE_COLORS[code], borderColor: STORE_COLORS[code] }}
                      >
                        保存 {STORE_NAMES[code]} 配置
                      </Button>
                    </Form.Item>
                  </Form>
                </div>
              )
            }))}
          />
        </div>
      )
    },
    {
      key: 'store_results',
      label: <Space><FileDoneOutlined />各商店状态</Space>,
      children: (
        <div>
          <Row gutter={16}>
            {stores.map(store => {
              const status = app.store_statuses?.find((s: any) => s.store_id === store.id)
              const cfg = STATUS_CONFIG[status?.status || 'not_submitted']
              return (
                <Col span={12} key={store.id} style={{ marginBottom: 16 }}>
                  <Card
                    size="small"
                    style={{ borderTop: `3px solid ${STORE_COLORS[store.code]}` }}
                    title={<span style={{ color: STORE_COLORS[store.code], fontWeight: 600 }}>{store.name}</span>}
                    extra={<Tag color={cfg.color} icon={cfg.icon}>{cfg.label}</Tag>}
                  >
                    {status ? (
                      <Descriptions size="small" column={2}>
                        {status.current_version && <Descriptions.Item label="当前版本">v{status.current_version}</Descriptions.Item>}
                        <Descriptions.Item label="后台状态"><StatusBadge status={status.status || 'not_submitted'} /></Descriptions.Item>
                        {status.review_notes && <Descriptions.Item label="备注" span={2}>{status.review_notes}</Descriptions.Item>}
                        {status.last_sync_at && <Descriptions.Item label="最后同步">{formatBeijingDateTime(status.last_sync_at)}</Descriptions.Item>}
                        {status.download_count > 0 && <Descriptions.Item label="下载量">{status.download_count.toLocaleString()}</Descriptions.Item>}
                        {status.rating > 0 && <Descriptions.Item label="评分">⭐ {status.rating.toFixed(1)}</Descriptions.Item>}
                      </Descriptions>
                    ) : (
                      <Empty description="尚未提交到此商店" image={Empty.PRESENTED_IMAGE_SIMPLE} />
                    )}
                  </Card>
                </Col>
              )
            })}
          </Row>
        </div>
      )
    },
    {
      key: 'basic',
      label: <Space><AppstoreOutlined />基础信息</Space>,
      children: (
        <Descriptions column={2} bordered size="small">
          <Descriptions.Item label="开发主体">{app.developer_name}</Descriptions.Item>
          <Descriptions.Item label="包名">{app.package_name}</Descriptions.Item>
          <Descriptions.Item label="分类">{app.category}</Descriptions.Item>
          <Descriptions.Item label="内容分级">{app.content_rating}</Descriptions.Item>
          <Descriptions.Item label="设备兼容">{app.device_compatibility}</Descriptions.Item>
          <Descriptions.Item label="包含广告">{app.has_advertising ? '是' : '否'}</Descriptions.Item>
          <Descriptions.Item label="最低Android版本">{app.min_android_version}</Descriptions.Item>
          <Descriptions.Item label="目标Android版本">{app.target_android_version}</Descriptions.Item>
          <Descriptions.Item label="一句话简介" span={2}>{app.brief_description || '-'}</Descriptions.Item>
          <Descriptions.Item label="详细描述" span={2}><Paragraph style={{ marginBottom: 0 }}>{app.description || '-'}</Paragraph></Descriptions.Item>
          <Descriptions.Item label="隐私政策">{app.privacy_policy_url || '-'}</Descriptions.Item>
          <Descriptions.Item label="客服链接">{app.support_url || '-'}</Descriptions.Item>
          <Descriptions.Item label="审核登录方式">{Number(app.review_login_type) === 2 ? '短信验证码' : '账号密码'}</Descriptions.Item>
          <Descriptions.Item label="测试账号">{app.review_account || '-'}</Descriptions.Item>
          <Descriptions.Item label="测试密码">{app.review_password || '-'}</Descriptions.Item>
          <Descriptions.Item label="测试手机号">{app.review_phone_number || '-'}</Descriptions.Item>
          <Descriptions.Item label="验证码 / 默认口令">{app.review_verification_code || '-'}</Descriptions.Item>
          <Descriptions.Item label="登录路径">{app.review_login_path || '-'}</Descriptions.Item>
          <Descriptions.Item label="补充说明" span={2}>{app.review_notes || '-'}</Descriptions.Item>
        </Descriptions>
      )
    }
  ]

  return (
    <div>
      {/* 顶部导航栏 */}
      <div style={{ display: 'flex', alignItems: 'center', marginBottom: 20, gap: 12 }}>
        <Button icon={<ArrowLeftOutlined />} onClick={onBack}>返回列表</Button>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          {app.icon_path
            ? <img src={toServerUrl(app.icon_path)} style={{ width: 40, height: 40, borderRadius: 10 }} />
            : <div style={{ width: 40, height: 40, borderRadius: 10, background: '#f0f0f0', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><AndroidOutlined style={{ fontSize: 24, color: '#91caff' }} /></div>
          }
          <div>
            <Title level={4} style={{ margin: 0 }}>{app.name}</Title>
            <Text type="secondary" style={{ fontSize: 13 }}>{app.package_name}</Text>
          </div>
        </div>
        <div style={{ marginLeft: 'auto' }}>
          <Space>
            <Button type="primary" icon={<PlusOutlined />} onClick={() => setActiveTab('versions')}>新建版本</Button>
            <Button icon={<ReloadOutlined />} onClick={onRefresh}>刷新状态</Button>
          </Space>
        </div>
      </div>

      {/* 主内容 Tabs */}
      <Card bodyStyle={{ padding: '0 24px 24px' }}>
        <Tabs activeKey={activeTab} onChange={setActiveTab} items={tabItems} />
      </Card>

      <Modal
        title={versionModal.record ? `编辑版本 v${versionModal.record.version_name}` : '编辑版本'}
        open={versionModal.open}
        onCancel={() => {
          setVersionModal({ open: false })
          versionEditForm.resetFields()
        }}
        footer={null}
      >
        <Form form={versionEditForm} layout="vertical" onFinish={handleEditVersion}>
          <Form.Item
            name="version_name"
            label="版本名"
            rules={[{ required: true, message: '请填写版本名' }, { pattern: /^\d+(\.\d+)*$/, message: '格式如 1.0.0' }]}
          >
            <Input />
          </Form.Item>
          <Form.Item
            name="update_description"
            label="更新说明"
            rules={[{ required: true, message: '请填写更新说明' }]}
          >
            <Input.TextArea rows={4} placeholder="小米和 OPPO 提交审核时会读取这里的更新说明" />
          </Form.Item>
          <div style={{ textAlign: 'right' }}>
            <Space>
              <Button onClick={() => {
                setVersionModal({ open: false })
                versionEditForm.resetFields()
              }}>取消</Button>
              <Button type="primary" htmlType="submit">保存</Button>
            </Space>
          </div>
        </Form>
      </Modal>
    </div>
  )
}

// ───── 发布管理 ─────
function ReleasePage() {
  const [releases, setReleases] = useState<any[]>([])
  const [apps, setApps] = useState<any[]>([])
  const [stores, setStores] = useState<any[]>([])
  const [loading, setLoading] = useState(false)
  const [publishModal, setPublishModal] = useState(false)
  const [resultModal, setResultModal] = useState<{ open: boolean; record?: any; logs?: any[]; loading?: boolean }>({ open: false })
  const [publishForm] = Form.useForm()
  const [filterForm] = Form.useForm()
  const [appVersions, setAppVersions] = useState<any[]>([])
  const [filters, setFilters] = useState<any>({})

  const load = useCallback(async () => {
    setLoading(true)
    const params = {
      ...filters,
      q: filters.q?.trim() || undefined,
    }
    const [relRes, appRes, storeRes]: any = await Promise.all([
      api.get('/releases', { params }),
      api.get('/apps'),
      api.get('/stores')
    ])
    setReleases(relRes.data)
    setApps(appRes.data)
    setStores(storeRes.data)
    setLoading(false)
  }, [filters])

  useEffect(() => { load() }, [load])

  const handleAppChange = async (appId: number) => {
    const r: any = await api.get(`/apps/${appId}/versions`)
    setAppVersions(r.data.filter((v: any) => v.apk_path_64)) // 只显示已上传64位APK的版本
    publishForm.setFieldValue('version_id', undefined)
  }

  const handlePublish = async (values: any) => {
    try {
      const res: any = await api.post('/releases', values)
      showSuccess('发布任务已创建', res.message)
      setPublishModal(false)
      publishForm.resetFields()
      load()
    } catch (e: any) {
      showError('创建发布任务失败', e)
    }
  }

  const handleCancel = async (id: number) => {
    try {
      const res: any = await api.post(`/releases/${id}/cancel`)
      showSuccess('发布任务已取消', res.message)
      load()
    } catch (e: any) {
      showError('取消失败', e)
    }
  }

  const handleViewResult = async (record: any) => {
    setResultModal({ open: true, record, logs: [], loading: true })
    try {
      const [detailRes, logRes]: any = await Promise.all([
        api.get(`/releases/${record.id}`),
        api.get(`/releases/${record.id}/logs`)
      ])
      setResultModal({ open: true, record: detailRes.data, logs: logRes.data, loading: false })
    } catch (e: any) {
      setResultModal({ open: true, record, logs: [], loading: false })
      showError('加载发布结果失败', e)
    }
  }

  const handleRefreshResult = async () => {
    if (!resultModal.record) return
    try {
      await api.post(`/releases/${resultModal.record.id}/refresh`)
      await handleViewResult(resultModal.record)
      load()
      showSuccess('发布结果已刷新')
    } catch (e: any) {
      showError('刷新失败', e)
    }
  }

  const handleReleaseAction = (record: any) => {
    if (record.status === 'pending') {
      Modal.confirm({
        title: '确认取消这条发布任务？',
        okText: '确认取消',
        cancelText: '继续保留',
        content: '这条任务还未开始提交到商店，取消后会直接收口，不会继续执行上传。',
        onOk: () => handleCancel(record.id),
      })
      return
    }

    if (record.status === 'uploading') {
      showInfo('任务正在上传中', '当前还不能中断，请稍后刷新结果或等待上传完成')
      return
    }

    if (['submitted', 'reviewing'].includes(record.status)) {
      showManualWithdrawGuide(record)
    }
  }

  const handleApplyFilters = () => {
    const values = filterForm.getFieldsValue()
    setFilters({
      app_id: values.app_id || undefined,
      store_id: values.store_id || undefined,
      status: values.status || undefined,
      terminal: values.terminal,
      q: values.q || undefined,
    })
  }

  const handleResetFilters = () => {
    filterForm.resetFields()
    setFilters({})
  }

  useEffect(() => {
    const hasOngoing = releases.some(r => ONGOING_RELEASE_STATUSES.includes(r.status))
    if (!hasOngoing) return
    const timer = setInterval(load, 5000)
    return () => clearInterval(timer)
  }, [releases, load])

  const resultDecision = resultModal.record ? getReleaseDecision(resultModal.record) : null

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
        <Title level={4} style={{ margin: 0 }}>发布管理</Title>
        <Space>
          <Button icon={<ReloadOutlined />} onClick={load}>刷新</Button>
          <Button type="primary" icon={<CloudUploadOutlined />} onClick={() => setPublishModal(true)}>新建发布</Button>
        </Space>
      </div>

      <Card size="small" style={{ marginBottom: 16 }}>
        <Form form={filterForm} layout="inline" onFinish={handleApplyFilters}>
          <Form.Item name="app_id" label="应用">
            <Select allowClear placeholder="全部应用" style={{ width: 240 }} showSearch optionFilterProp="children">
              {apps.map((app) => (
                <Option key={app.id} value={app.id}>{app.name}</Option>
              ))}
            </Select>
          </Form.Item>
          <Form.Item name="store_id" label="商店">
            <Select allowClear placeholder="全部商店" style={{ width: 160 }}>
              {stores
                .filter((store) => REAL_RELEASE_STORE_CODES.includes(store.code))
                .map((store) => (
                  <Option key={store.id} value={store.id}>{store.name}</Option>
                ))}
            </Select>
          </Form.Item>
          <Form.Item name="status" label="后台状态">
            <Select allowClear placeholder="全部状态" style={{ width: 160 }}>
              {Object.entries(STATUS_CONFIG)
                .filter(([key]) => key !== 'not_submitted')
                .map(([key, cfg]) => (
                  <Option key={key} value={key}>{cfg.label}</Option>
                ))}
            </Select>
          </Form.Item>
          <Form.Item name="terminal" label="终态判定">
            <Select allowClear placeholder="全部" style={{ width: 180 }}>
              <Option value="false">仅看进行中</Option>
              <Option value="true">仅看终态</Option>
            </Select>
          </Form.Item>
          <Form.Item name="q" label="关键词">
            <Input
              allowClear
              placeholder="应用名 / 包名 / 版本 / 步骤"
              style={{ width: 260 }}
              onPressEnter={() => handleApplyFilters()}
            />
          </Form.Item>
          <Form.Item>
            <Space>
              <Button type="primary" onClick={handleApplyFilters}>筛选</Button>
              <Button onClick={handleResetFilters}>重置</Button>
            </Space>
          </Form.Item>
        </Form>
      </Card>

      <Table
        loading={loading}
        dataSource={releases}
        rowKey="id"
        scroll={{ x: 1880 }}
        rowClassName={() => 'clickable-row'}
        onRow={(record) => ({
          onClick: () => handleViewResult(record),
          style: { cursor: 'pointer' },
        })}
        columns={[
          { title: 'ID', dataIndex: 'id', width: 60 },
          { title: '应用', dataIndex: 'app_name', render: (v: string, r: any) => (
            <div><Text strong>{v}</Text><br /><Text type="secondary" style={{ fontSize: 12 }}>{r.package_name}</Text></div>
          )},
          { title: '版本', dataIndex: 'version_name', width: 100,
            render: (v: string) => <Tag color="blue">v{v}</Tag> },
          { title: '目标商店', dataIndex: 'store_name', width: 100,
            render: (v: string, r: any) => <Tag color={STORE_COLORS[r.store_code]}>{v}</Tag> },
          { title: '状态', dataIndex: 'status', width: 110,
            render: (v: string) => <StatusBadge status={v} /> },
          {
            title: '终态判断',
            width: 150,
            render: (_: any, r: any) => {
              const decision = getReleaseDecision(r)
              return <Tag color={decision.tagColor}>{decision.tagLabel}</Tag>
            }
          },
          { title: '进度', dataIndex: 'progress', width: 90, render: (v: number) => `${v || 0}%` },
          { title: '平台步骤', dataIndex: 'current_step', width: 180, ellipsis: true },
          {
            title: '状态解读',
            width: 360,
            render: (_: any, r: any) => {
              const decision = getReleaseDecision(r)
              return <Text type="secondary">{decision.description}</Text>
            }
          },
          { title: '提交人', dataIndex: 'submitted_by_name', width: 100 },
          { title: '提交时间', dataIndex: 'submitted_at', width: 160,
            render: (v: string) => formatBeijingDateTime(v) },
          { title: '完成时间', dataIndex: 'completed_at', width: 160,
            render: (v: string) => formatBeijingDateTime(v) },
          {
            title: '操作',
            width: 220,
            fixed: 'right',
            render: (_: any, r: any) => (
              <Space wrap>
                <Button size="small" icon={<EyeOutlined />} onClick={(e) => {
                  e.stopPropagation()
                  handleViewResult(r)
                }}>结果</Button>
                {r.status === 'pending' && (
                  <Button size="small" danger onClick={(e) => {
                    e.stopPropagation()
                    handleReleaseAction(r)
                  }}>取消</Button>
                )}
                {r.status === 'uploading' && (
                  <Button size="small" disabled onClick={(e) => e.stopPropagation()}>上传中</Button>
                )}
                {['submitted', 'reviewing'].includes(r.status) && (
                  <Button size="small" onClick={(e) => {
                    e.stopPropagation()
                    handleReleaseAction(r)
                  }}>撤回指引</Button>
                )}
              </Space>
            )
          }
        ]}
      />

      <Modal title="新建发布任务" open={publishModal} onCancel={() => setPublishModal(false)} footer={null}>
        <Form form={publishForm} layout="vertical" onFinish={handlePublish}>
          <Form.Item name="app_id" label="选择应用" rules={[{ required: true }]}>
            <Select placeholder="请选择应用" onChange={handleAppChange} showSearch optionFilterProp="children">
              {apps.map(a => <Option key={a.id} value={a.id}>{a.name} ({a.package_name})</Option>)}
            </Select>
          </Form.Item>
          <Form.Item name="version_id" label="选择版本" rules={[{ required: true }]}
            extra={appVersions.length === 0 ? '⚠️ 只显示已上传 APK 的版本' : undefined}>
            <Select placeholder="请先选择应用" disabled={!appVersions.length}>
              {appVersions.map(v => <Option key={v.id} value={v.id}>v{v.version_name} (build {v.version_code})</Option>)}
            </Select>
          </Form.Item>
          <Form.Item name="store_ids" label="目标商店（可多选）" rules={[{ required: true }]}>
            <Select mode="multiple" placeholder="选择要发布的商店">
              {stores.map(s => (
                <Option key={s.id} value={s.id} disabled={!REAL_RELEASE_STORE_CODES.includes(s.code)}>
                  <Space>
                    <Tag color={STORE_COLORS[s.code]}>{s.name}</Tag>
                    {!REAL_RELEASE_STORE_CODES.includes(s.code) && <Text type="secondary">暂未真实对接</Text>}
                  </Space>
                </Option>
              ))}
            </Select>
          </Form.Item>
          <div style={{ textAlign: 'right' }}>
            <Space>
              <Button onClick={() => setPublishModal(false)}>取消</Button>
              <Button type="primary" htmlType="submit" icon={<CloudUploadOutlined />}>提交发布</Button>
            </Space>
          </div>
        </Form>
      </Modal>

      <Modal
        title={resultModal.record ? `发布结果 #${resultModal.record.id}` : '发布结果'}
        open={resultModal.open}
        onCancel={() => setResultModal({ open: false })}
        footer={null}
        width={980}
      >
        {resultModal.loading ? (
          <div style={{ textAlign: 'center', padding: 40 }}><Spin /></div>
        ) : !resultModal.record ? (
          <Empty description="暂无结果" />
        ) : (
          <div>
            <Descriptions bordered size="small" column={2}>
              <Descriptions.Item label="应用">{resultModal.record.app_name}</Descriptions.Item>
              <Descriptions.Item label="商店">{resultModal.record.store_name}</Descriptions.Item>
              <Descriptions.Item label="版本">v{resultModal.record.version_name}</Descriptions.Item>
              <Descriptions.Item label="状态"><StatusBadge status={resultModal.record.status} /></Descriptions.Item>
              <Descriptions.Item label="终态判断">
                {resultDecision ? <Tag color={resultDecision.tagColor}>{resultDecision.tagLabel}</Tag> : '-'}
              </Descriptions.Item>
              <Descriptions.Item label="进度">{resultModal.record.progress || 0}%</Descriptions.Item>
              <Descriptions.Item label="当前步骤">{resultModal.record.current_step || '-'}</Descriptions.Item>
              <Descriptions.Item label="商店追踪标识">{resultModal.record.store_release_id || '-'}</Descriptions.Item>
              <Descriptions.Item label="最后更新时间">{formatBeijingDateTime(resultModal.record.updated_at)}</Descriptions.Item>
              <Descriptions.Item label="状态解读" span={2}>{resultDecision?.description || '-'}</Descriptions.Item>
              <Descriptions.Item label="错误信息" span={2}>{resultModal.record.error_message || '-'}</Descriptions.Item>
            </Descriptions>

            {resultModal.record.store_code === 'xiaomi' && (
              <Alert
                type="info"
                showIcon
                style={{ marginTop: 16 }}
                message="小米官方未开放审核状态接口"
                description="刷新结果时，系统会调用官方应用包查询接口，结合 packageInfo.versionCode 和 onlineVersionCode 推断目标版本是否已被商店接收、是否已上线。"
              />
            )}

            {resultModal.record.store_code === 'oppo' && (
              <Alert
                type="info"
                showIcon
                style={{ marginTop: 16 }}
                message="OPPO 刷新会分两段执行"
                description="系统会先查发布任务状态；任务处理成功后，再查询应用详情和审核状态，因此你会同时看到任务结果与商店侧审核结果。"
              />
            )}

            {resultModal.record.store_code === 'huawei' && (
              <Alert
                type="info"
                showIcon
                style={{ marginTop: 16 }}
                message="华为刷新会读取应用信息"
                description="系统会查询华为 AppGallery Connect 的 app-info，结合 versionCode、onShelfVersionCode 和 releaseState 推断目标版本是否已被接收、是否已上线。"
              />
            )}

            {resultModal.record.store_code === 'vivo' && (
              <Alert
                type="info"
                showIcon
                style={{ marginTop: 16 }}
                message="vivo 刷新会读取应用详情"
                description="系统会查询 vivo app.query.details，并展示 versionCode、status、saleStatus 等字段；当前如果任务已进入审核阶段，后台尚未接入官方撤回审核接口。"
              />
            )}

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', margin: '16px 0 12px' }}>
              <Title level={5} style={{ margin: 0 }}>执行日志</Title>
              <Button icon={<ReloadOutlined />} onClick={handleRefreshResult}>刷新结果</Button>
            </div>

            <Table
              size="small"
              rowKey="id"
              pagination={false}
              dataSource={resultModal.logs || []}
              locale={{ emptyText: '暂无日志' }}
              columns={[
                { title: '时间', dataIndex: 'created_at', width: 180, render: (v: string) => formatBeijingDateTime(v) },
                { title: '级别', dataIndex: 'log_level', width: 90, render: (v: string) => <Tag color={v === 'error' ? 'error' : v === 'warn' ? 'warning' : 'blue'}>{v}</Tag> },
                { title: '步骤', dataIndex: 'step', width: 140 },
                { title: '说明', dataIndex: 'message' },
              ]}
            />

            <Divider />
            <Title level={5}>商店原始响应</Title>
            <pre style={{ background: '#fafafa', padding: 12, borderRadius: 8, maxHeight: 260, overflow: 'auto', marginBottom: 0 }}>
              {resultModal.record.store_response
                ? (() => {
                    try { return JSON.stringify(JSON.parse(resultModal.record.store_response), null, 2) }
                    catch { return resultModal.record.store_response }
                  })()
                : '暂无'}
            </pre>
          </div>
        )}
      </Modal>
    </div>
  )
}

// ───── 主应用 ─────
export default function App() {
  const [user, setUser] = useState<any>(() => {
    const token = localStorage.getItem('token')
    if (!token) return null
    try {
      const payload = JSON.parse(atob(token.split('.')[1]))
      return payload
    } catch { return null }
  })
  const [page, setPage] = useState('dashboard')

  const handleLogin = (_token: string, u: any) => setUser(u)
  const handleLogout = () => { localStorage.removeItem('token'); setUser(null) }

  if (!user) return <ConfigProvider locale={zhCN}><LoginPage onLogin={handleLogin} /></ConfigProvider>

  const pages: Record<string, JSX.Element> = {
    dashboard: <Dashboard onNavigate={setPage} />,
    developers: <DevelopersPage />,
    apps: <AppsPage />,
    store_credentials: <StoreCredentialsPage />,
    releases: <ReleasePage />,
  }

  return (
    <ConfigProvider locale={zhCN} theme={{ token: { colorPrimary: '#1677ff' } }}>
      <Layout style={{ minHeight: '100vh' }}>
        <Sider width={200} style={{ background: '#001529' }}>
          <div style={{ height: 64, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'white', borderBottom: '1px solid rgba(255,255,255,.1)' }}>
            <Space><AndroidOutlined style={{ fontSize: 20 }} /><span style={{ fontWeight: 600 }}>发包管理后台</span></Space>
          </div>
          <Menu
            theme="dark"
            mode="inline"
            selectedKeys={[page]}
            onClick={({ key }) => setPage(key)}
            items={[
              { key: 'dashboard', icon: <DashboardOutlined />, label: '系统概览' },
              { type: 'divider' },
              { key: 'developers', icon: <TeamOutlined />, label: '开发主体' },
              { key: 'apps', icon: <AppstoreOutlined />, label: '应用管理' },
              { type: 'divider' },
              { key: 'store_credentials', icon: <KeyOutlined />, label: '商店密钥' },
              { type: 'divider' },
              { key: 'releases', icon: <CloudUploadOutlined />, label: '发布管理' },
            ]}
          />
        </Sider>
        <Layout>
          <Header style={{ background: '#fff', padding: '0 24px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', boxShadow: '0 1px 4px rgba(0,0,0,.08)' }}>
            <div style={{ color: '#666', fontSize: 14 }}>
              {{ dashboard: '系统概览', developers: '开发主体管理', apps: '应用管理', store_credentials: '商店密钥管理', releases: '发布管理' }[page]}
            </div>
            <Space>
              <Text type="secondary">{user.username}</Text>
              <Tag color="blue">{user.role}</Tag>
              <Button icon={<LogoutOutlined />} onClick={handleLogout}>退出</Button>
            </Space>
          </Header>
          <Content style={{ margin: 24, background: '#f5f5f5', minHeight: 360 }}>
            <div style={{ background: '#fff', padding: 24, borderRadius: 8, minHeight: 'calc(100vh - 112px)' }}>
              {pages[page] || <Empty description="页面不存在" />}
            </div>
          </Content>
        </Layout>
      </Layout>
    </ConfigProvider>
  )
}
