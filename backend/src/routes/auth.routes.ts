import { Router } from 'express';
import { body } from 'express-validator';
import authController from '../controllers/AuthController';
import { authenticate } from '../middlewares/auth.middleware';

const router = Router();

// 注册验证规则
const registerValidation = [
  body('username')
    .notEmpty().withMessage('用户名不能为空')
    .isLength({ min: 3, max: 50 }).withMessage('用户名长度必须在3-50个字符之间')
    .matches(/^[a-zA-Z0-9_]+$/).withMessage('用户名只能包含字母、数字和下划线'),
  body('email')
    .notEmpty().withMessage('邮箱不能为空')
    .isEmail().withMessage('邮箱格式不正确'),
  body('password')
    .notEmpty().withMessage('密码不能为空')
    .isLength({ min: 6, max: 50 }).withMessage('密码长度必须在6-50个字符之间'),
  body('confirmPassword')
    .notEmpty().withMessage('确认密码不能为空')
    .custom((value, { req }) => value === req.body.password)
    .withMessage('密码和确认密码不匹配')
];

// 登录验证规则
const loginValidation = [
  body('username')
    .notEmpty().withMessage('用户名或邮箱不能为空'),
  body('password')
    .notEmpty().withMessage('密码不能为空')
];

// 更新密码验证规则
const updatePasswordValidation = [
  body('oldPassword')
    .notEmpty().withMessage('旧密码不能为空'),
  body('newPassword')
    .notEmpty().withMessage('新密码不能为空')
    .isLength({ min: 6, max: 50 }).withMessage('新密码长度必须在6-50个字符之间')
];

// 公开路由
router.post('/register', registerValidation, authController.register);
router.post('/login', loginValidation, authController.login);
router.post('/refresh-token', authController.refreshToken);

// 需要认证的路由
router.get('/me', authenticate, authController.getCurrentUser);
router.put('/profile', authenticate, authController.updateProfile);
router.put('/password', authenticate, updatePasswordValidation, authController.updatePassword);
router.post('/logout', authenticate, authController.logout);

export default router;