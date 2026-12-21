import * as cdk from 'aws-cdk-lib';
import { Duration, RemovalPolicy, Stack, type StackProps } from 'aws-cdk-lib';
import * as acm from 'aws-cdk-lib/aws-certificatemanager';
import * as amplify from 'aws-cdk-lib/aws-amplify';
import * as autoscaling from 'aws-cdk-lib/aws-autoscaling';
import * as cloudfront from 'aws-cdk-lib/aws-cloudfront';
import * as origins from 'aws-cdk-lib/aws-cloudfront-origins';
import * as cloudwatch from 'aws-cdk-lib/aws-cloudwatch';
import * as ec2 from 'aws-cdk-lib/aws-ec2';
import * as ecr from 'aws-cdk-lib/aws-ecr';
import * as elbv2 from 'aws-cdk-lib/aws-elasticloadbalancingv2';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as logs from 'aws-cdk-lib/aws-logs';
import * as rds from 'aws-cdk-lib/aws-rds';
import * as secretsmanager from 'aws-cdk-lib/aws-secretsmanager';
import * as s3 from 'aws-cdk-lib/aws-s3';
import * as sns from 'aws-cdk-lib/aws-sns';
import * as sqs from 'aws-cdk-lib/aws-sqs';
import * as ssm from 'aws-cdk-lib/aws-ssm';
import * as wafv2 from 'aws-cdk-lib/aws-wafv2';

export class OrionEnvironmentStack extends Stack {
  constructor(scope: cdk.App, id: string, props?: StackProps) {
    super(scope, id, props);
    const envName = 'production';
    const prefix = 'orion';
    const dashboardBranch = 'main';
    cdk.Tags.of(this).add('Application', 'Orion');
    cdk.Tags.of(this).add('Environment', envName);

    const rootDomain = String(this.node.tryGetContext('rootDomain') ?? '').trim();
    const apiCertificateArn = String(this.node.tryGetContext('apiCertificateArn') ?? '').trim();
    const mediaCertificateArn = String(this.node.tryGetContext('mediaCertificateArn') ?? '').trim();
    const backendPhase = String(this.node.tryGetContext('backendPhase') ?? 'active');
    if (!['teardown', 'active'].includes(backendPhase)) throw new Error('backendPhase must be teardown or active');
    if (!rootDomain) throw new Error('rootDomain is required for the HTTPS API');
    if (backendPhase === 'active' && !apiCertificateArn) throw new Error('apiCertificateArn is required for the HTTPS API');
    const hasCustomMediaDomain = Boolean(rootDomain && mediaCertificateArn);

    const cloudFrontPublicKey = new cdk.CfnParameter(this, 'CloudFrontPublicKey', {
      type: 'String',
      noEcho: true,
      description: 'PEM public key paired with the CloudFront signing private key secret.',
    });
    const amplifyGithubToken = new cdk.CfnParameter(this, 'AmplifyGithubToken', {
      type: 'String',
      noEcho: true,
      description:
        'GitHub PAT for the Amplify GitHub App (repo + admin:repo_hook). Connects orion-dashboard-ssr to this repository.',
    });
    const playerReleaseCertSha256 = new cdk.CfnParameter(this, 'PlayerReleaseCertSha256', {
      type: 'String',
      default: '',
      description: 'SHA-256 fingerprint of the Android production signing certificate.',
    });
    const githubOwner = new cdk.CfnParameter(this, 'GitHubOwner', {
      type: 'String',
      default: String(this.node.tryGetContext('githubOwner') ?? 'AnshikaTrivedii'),
      description: 'GitHub organization or user that owns the Orion repository.',
    });
    const githubRepo = new cdk.CfnParameter(this, 'GitHubRepo', {
      type: 'String',
      default: String(this.node.tryGetContext('githubRepo') ?? 'Digital-Signage-Orion'),
      description: 'GitHub repository Amplify Hosting Compute builds from.',
    });

    const vpc = new ec2.Vpc(this, 'Vpc', {
      vpcName: `${prefix}-vpc`,
      maxAzs: 2,
      natGateways: 0,
      subnetConfiguration: [
        { name: 'public', subnetType: ec2.SubnetType.PUBLIC, cidrMask: 24 },
        // Keep the old empty application CIDRs so database subnets are never replaced.
        { name: 'application', subnetType: ec2.SubnetType.PRIVATE_WITH_EGRESS, cidrMask: 24 },
        { name: 'database', subnetType: ec2.SubnetType.PRIVATE_ISOLATED, cidrMask: 24 },
      ],
    });
    vpc.addGatewayEndpoint('S3Endpoint', { service: ec2.GatewayVpcEndpointAwsService.S3 });

    const mediaBucket = new s3.Bucket(this, 'MediaBucket', {
      bucketName: `${prefix}-media-${this.account}`,
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      encryption: s3.BucketEncryption.S3_MANAGED,
      versioned: true,
      enforceSSL: true,
      lifecycleRules: [
        { abortIncompleteMultipartUploadAfter: Duration.days(7), noncurrentVersionExpiration: Duration.days(30) },
      ],
      removalPolicy: RemovalPolicy.RETAIN_ON_UPDATE_OR_DELETE,
      autoDeleteObjects: false,
    });

    const publicKey = new cloudfront.PublicKey(this, 'MediaPublicKey', {
      encodedKey: cloudFrontPublicKey.valueAsString,
      comment: `${prefix} media signed-url verifier`,
    });
    const keyGroup = new cloudfront.KeyGroup(this, 'MediaKeyGroup', { items: [publicKey] });
    const mediaDistribution = new cloudfront.Distribution(this, 'MediaDistribution', {
      comment: `${prefix} private media`,
      ...(hasCustomMediaDomain
        ? {
            domainNames: [`media.${rootDomain}`],
            certificate: acm.Certificate.fromCertificateArn(this, 'MediaCertificate', mediaCertificateArn),
          }
        : {}),
      priceClass: cloudfront.PriceClass.PRICE_CLASS_200,
      defaultBehavior: {
        origin: origins.S3BucketOrigin.withOriginAccessControl(mediaBucket),
        viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
        cachePolicy: cloudfront.CachePolicy.CACHING_OPTIMIZED,
        trustedKeyGroups: [keyGroup],
      },
    });

    const apiRepository = new ecr.Repository(this, 'ApiRepository', {
      repositoryName: `${prefix}-api`,
      imageScanOnPush: true,
      removalPolicy: RemovalPolicy.RETAIN_ON_UPDATE_OR_DELETE,
      lifecycleRules: [{ maxImageCount: 40 }],
    });
    const workerRepository = new ecr.Repository(this, 'WorkerRepository', {
      repositoryName: `${prefix}-worker`,
      imageScanOnPush: true,
      removalPolicy: RemovalPolicy.RETAIN_ON_UPDATE_OR_DELETE,
      lifecycleRules: [{ maxImageCount: 40 }],
    });

    const apiImageParameter = new ssm.StringParameter(this, 'ApiImageParameter', {
      parameterName: `/${prefix}/api-image`,
      stringValue: `${apiRepository.repositoryUri}:bootstrap`,
    });
    const workerImageParameter = new ssm.StringParameter(this, 'WorkerImageParameter', {
      parameterName: `/${prefix}/worker-image`,
      stringValue: `${workerRepository.repositoryUri}:bootstrap`,
    });

    const deadLetterQueue = new sqs.Queue(this, 'PopLogDeadLetterQueue', {
      queueName: `${prefix}-pop-log-dlq`,
      encryption: sqs.QueueEncryption.SQS_MANAGED,
      retentionPeriod: Duration.days(14),
    });
    const popLogQueue = new sqs.Queue(this, 'PopLogQueue', {
      queueName: `${prefix}-pop-log`,
      encryption: sqs.QueueEncryption.SQS_MANAGED,
      visibilityTimeout: Duration.seconds(120),
      receiveMessageWaitTime: Duration.seconds(20),
      deadLetterQueue: { queue: deadLetterQueue, maxReceiveCount: 5 },
    });

    const jwtSecret = new secretsmanager.Secret(this, 'JwtSecret', {
      secretName: `${prefix}/jwt`,
      generateSecretString: {
        secretStringTemplate: JSON.stringify({ value: '' }),
        generateStringKey: 'value',
        passwordLength: 64,
        excludePunctuation: true,
      },
    });
    const cloudFrontPrivateKeySecret = new secretsmanager.Secret(this, 'CloudFrontPrivateKey', {
      secretName: `${prefix}/cloudfront-private-key`,
      description: 'Replace this placeholder with the PEM private key matching CloudFrontPublicKey.',
      secretStringValue: cdk.SecretValue.unsafePlainText('pending-upload-pem-private-key'),
    });

    const databaseSecurityGroup = new ec2.SecurityGroup(this, 'DatabaseSecurityGroup', { vpc, allowAllOutbound: false });

    const database = new rds.DatabaseInstance(this, 'Database', {
      engine: rds.DatabaseInstanceEngine.postgres({ version: rds.PostgresEngineVersion.VER_16 }),
      instanceType: ec2.InstanceType.of(ec2.InstanceClass.T4G, ec2.InstanceSize.SMALL),
      vpc,
      vpcSubnets: { subnetType: ec2.SubnetType.PRIVATE_ISOLATED },
      securityGroups: [databaseSecurityGroup],
      credentials: rds.Credentials.fromGeneratedSecret('orion'),
      databaseName: 'orion',
      multiAz: false,
      allocatedStorage: 20,
      maxAllocatedStorage: 100,
      storageType: rds.StorageType.GP3,
      storageEncrypted: true,
      backupRetention: Duration.days(7),
      deletionProtection: false,
      removalPolicy: RemovalPolicy.SNAPSHOT,
      publiclyAccessible: false,
    });
    // The original DB entered the terminal inaccessible-encryption-credentials
    // state. Restore its final snapshot while preserving the existing secret and
    // the old DB resource until the replacement has been verified.
    const databaseResource = database.node.defaultChild as rds.CfnDBInstance;
    databaseResource.addPropertyOverride(
      'DBSnapshotIdentifier',
      'rds-final:orion-databaseb269d8bb-piti9kjgjmky-db-jh4u47swsart5btbw6dcfnthpm',
    );
    for (const property of ['DBName', 'MasterUsername', 'MasterUserPassword', 'StorageEncrypted']) {
      databaseResource.addPropertyDeletionOverride(property);
    }
    databaseResource.applyRemovalPolicy(RemovalPolicy.RETAIN);
    const opsTopic = new sns.Topic(this, 'OpsTopic', { displayName: `${prefix}-ops` });
    new rds.CfnEventSubscription(this, 'DatabaseEventSubscription', {
      snsTopicArn: opsTopic.topicArn,
      sourceType: 'db-instance',
      sourceIds: [database.instanceIdentifier],
      eventCategories: ['failure', 'failover', 'deletion', 'maintenance', 'recovery', 'backup'],
      enabled: true,
    });

    const applicationLogGroup = new logs.LogGroup(this, 'ApplicationLogs', {
      logGroupName: `/orion/${envName}/application`,
      retention: logs.RetentionDays.TWO_WEEKS,
      removalPolicy: RemovalPolicy.RETAIN_ON_UPDATE_OR_DELETE,
    });

    const apiPublicUrl = `https://api.${rootDomain}`;
    const mediaPublicUrl = hasCustomMediaDomain
      ? `https://media.${rootDomain}`
      : `https://${mediaDistribution.distributionDomainName}`;

    const dashboardBuildSpec = [
      'version: 1',
      'applications:',
      '  - appRoot: apps/web',
      '    frontend:',
      '      buildPath: /',
      '      phases:',
      '        preBuild:',
      '          commands:',
      '            - nvm use 22 || true',
      '            - npm ci',
      '            - bash infra/aws/scripts/prepare-amplify-compute.sh pre',
      '        build:',
      '          commands:',
      '            - npm run build:amplify --workspace @orion/web',
      '            - bash infra/aws/scripts/prepare-amplify-compute.sh post',
      '      artifacts:',
      '        baseDirectory: apps/web/.next',
      '        files:',
      "          - '**/*'",
      '      cache:',
      '        paths:',
      '          - node_modules/**/*',
      '          - apps/web/.next/cache/**/*',
    ].join('\n');

    const amplifyServiceRole = new iam.Role(this, 'AmplifyHostingRole', {
      roleName: `${prefix}-amplify-hosting`,
      description: 'Amplify Hosting service role for Orion dashboard SSR compute.',
      assumedBy: new iam.ServicePrincipal('amplify.amazonaws.com'),
      managedPolicies: [
        iam.ManagedPolicy.fromAwsManagedPolicyName('AdministratorAccess-Amplify'),
      ],
    });

    const webApp = new amplify.CfnApp(this, 'DashboardComputeHosting', {
      name: `${prefix}-dashboard-ssr`,
      platform: 'WEB_COMPUTE',
      iamServiceRole: amplifyServiceRole.roleArn,
      repository: cdk.Fn.join('', [
        'https://github.com/',
        githubOwner.valueAsString,
        '/',
        githubRepo.valueAsString,
      ]),
      accessToken: amplifyGithubToken.valueAsString,
      buildSpec: dashboardBuildSpec,
      environmentVariables: [
        { name: 'NEXT_PUBLIC_API_URL', value: apiPublicUrl },
        { name: 'NODE_VERSION', value: '22' },
        { name: 'AMPLIFY_MONOREPO_APP_ROOT', value: 'apps/web' },
        { name: 'NEXT_TELEMETRY_DISABLED', value: '1' },
      ],
    });
    webApp.node.addDependency(amplifyServiceRole);
    new amplify.CfnBranch(this, 'DashboardComputeBranch', {
      appId: webApp.attrAppId,
      branchName: dashboardBranch,
      enableAutoBuild: true,
      stage: 'PRODUCTION',
      framework: 'Next.js - SSR',
      environmentVariables: [
        { name: 'NEXT_PUBLIC_API_URL', value: apiPublicUrl },
        { name: 'NODE_VERSION', value: '22' },
      ],
    });
    const dashboardOrigins = [
      `https://${webApp.attrDefaultDomain}`,
      `https://${dashboardBranch}.${webApp.attrDefaultDomain}`,
    ];
    if (rootDomain) dashboardOrigins.push(`https://${rootDomain}`, `https://www.${rootDomain}`);
    const staffOrigins = (process.env.PLATFORM_FRONTEND_ORIGINS || `https://staff.${rootDomain}`)
      .split(',').map(origin => origin.trim()).filter(Boolean);
    for (const origin of staffOrigins) {
      const url = new URL(origin);
      if (url.protocol !== 'https:' || url.origin !== origin) throw new Error('PLATFORM_FRONTEND_ORIGINS must contain exact HTTPS origins');
    }
    dashboardOrigins.push(...staffOrigins);

    mediaBucket.addCorsRule({
      allowedOrigins: dashboardOrigins,
      allowedMethods: [s3.HttpMethods.PUT],
      allowedHeaders: ['*'],
      maxAge: 600,
    });

    if (backendPhase === 'active') {
      const appSecurityGroup = new ec2.SecurityGroup(this, 'AppSecurityGroup', { vpc, allowAllOutbound: true });
      appSecurityGroup.addIngressRule(ec2.Peer.anyIpv4(), ec2.Port.tcp(22), 'Key-only SSH for debugging');
      databaseSecurityGroup.addIngressRule(appSecurityGroup, ec2.Port.tcp(5432), 'App PostgreSQL');

      const albSecurityGroup = new ec2.SecurityGroup(this, 'ApiAlbSecurityGroupV2', { vpc, allowAllOutbound: true });
      albSecurityGroup.addIngressRule(ec2.Peer.anyIpv4(), ec2.Port.tcp(443), 'Public HTTPS');
      albSecurityGroup.addIngressRule(ec2.Peer.anyIpv4(), ec2.Port.tcp(80), 'Redirect HTTP to HTTPS');
      appSecurityGroup.addIngressRule(albSecurityGroup, ec2.Port.tcp(3001), 'ALB API traffic');
      const alb = new elbv2.ApplicationLoadBalancer(this, 'ApiLoadBalancerV2', {
        loadBalancerName: `${prefix}-api-v2`,
        vpc,
        internetFacing: true,
        securityGroup: albSecurityGroup,
        idleTimeout: Duration.seconds(60),
      });
      alb.addListener('HttpRedirect', {
        port: 80,
        defaultAction: elbv2.ListenerAction.redirect({ protocol: 'HTTPS', port: '443', permanent: true }),
      });
      const listener = alb.addListener('HttpsListener', {
        port: 443,
        protocol: elbv2.ApplicationProtocol.HTTPS,
        certificates: [elbv2.ListenerCertificate.fromArn(apiCertificateArn)],
        sslPolicy: elbv2.SslPolicy.RECOMMENDED_TLS,
      });

      const appRole = this.createInstanceRole({
        id: 'AppRole',
        repository: apiRepository,
        logGroup: applicationLogGroup,
        imageParameter: apiImageParameter,
        jwtSecret,
        cloudFrontSecret: cloudFrontPrivateKeySecret,
        databaseSecret: database.secret!,
        mediaBucket,
        sendQueue: popLogQueue,
        consumeQueue: popLogQueue,
        consumeQueueDlq: deadLetterQueue,
      });
      workerRepository.grantPull(appRole);
      workerImageParameter.grantRead(appRole);
      const appAsg = this.createCombinedAsg({
        vpc,
        role: appRole,
        securityGroup: appSecurityGroup,
        database,
        jwtSecret,
        cloudFrontPrivateKeySecret,
        apiImageParameter,
        workerImageParameter,
        logGroupName: applicationLogGroup.logGroupName,
        apiEnvironment: {
          PORT: '3001',
          POP_LOG_QUEUE_URL: popLogQueue.queueUrl,
          PLAYER_HEARTBEAT_LOG: 'false',
          PLAYER_POP_LOG: 'false',
          PLAYER_RELEASE_CERT_SHA256: playerReleaseCertSha256.valueAsString,
          S3_USE_LOCAL_STORAGE: 'false',
          S3_BUCKET: mediaBucket.bucketName,
          S3_REGION: this.region,
          CORS_ORIGINS: dashboardOrigins.join(','),
          CLOUDFRONT_MEDIA_DOMAIN: mediaPublicUrl,
          CLOUDFRONT_KEY_PAIR_ID: publicKey.publicKeyId,
          METRICS_NAMESPACE: `Orion/${envName}`,
          ORION_ENV: envName,
          CLOUDWATCH_METRICS: 'true',
        },
        workerEnvironment: {
          POP_LOG_QUEUE_URL: popLogQueue.queueUrl,
          METRICS_NAMESPACE: `Orion/${envName}`,
          ORION_ENV: envName,
          CLOUDWATCH_METRICS: 'true',
        },
      });
      const apiTargetGroup = listener.addTargets('ApiTargets', {
        port: 3001,
        protocol: elbv2.ApplicationProtocol.HTTP,
        targets: [appAsg],
        healthCheck: {
          path: '/api/ready',
          healthyHttpCodes: '200',
          interval: Duration.seconds(30),
          healthyThresholdCount: 2,
          unhealthyThresholdCount: 3,
          timeout: Duration.seconds(5),
        },
      });
      appAsg.scaleOnCpuUtilization('AppCpuScaling', { targetUtilizationPercent: 60 });
      appAsg.scaleOnMetric('QueueScaling', {
        metric: popLogQueue.metricApproximateNumberOfMessagesVisible(),
        scalingSteps: [
          { lower: 200, change: 1 },
          { lower: 2000, change: 2 },
        ],
        adjustmentType: autoscaling.AdjustmentType.CHANGE_IN_CAPACITY,
      });

      const webAcl = new wafv2.CfnWebACL(this, 'ApiWebAclV2', {
        defaultAction: { allow: {} },
        scope: 'REGIONAL',
        visibilityConfig: { cloudWatchMetricsEnabled: true, metricName: `${prefix}-waf-v2`, sampledRequestsEnabled: true },
        rules: [
          {
            name: 'AWSCommonRules',
            priority: 0,
            overrideAction: { none: {} },
            statement: {
              managedRuleGroupStatement: {
                vendorName: 'AWS',
                name: 'AWSManagedRulesCommonRuleSet',
                ruleActionOverrides: [
                  { name: 'SizeRestrictions_BODY', actionToUse: { count: {} } },
                  { name: 'GenericRFI_BODY', actionToUse: { count: {} } },
                ],
              },
            },
            visibilityConfig: { cloudWatchMetricsEnabled: true, metricName: 'common-v2', sampledRequestsEnabled: true },
          },
          {
            name: 'RateLimitNonPlayers',
            priority: 1,
            action: { block: {} },
            statement: {
              rateBasedStatement: {
                aggregateKeyType: 'IP',
                limit: 5000,
                scopeDownStatement: {
                  notStatement: {
                    statement: {
                      byteMatchStatement: {
                        fieldToMatch: { uriPath: {} },
                        positionalConstraint: 'STARTS_WITH',
                        searchString: '/api/player/',
                        textTransformations: [{ priority: 0, type: 'NONE' }],
                      },
                    },
                  },
                },
              },
            },
            visibilityConfig: { cloudWatchMetricsEnabled: true, metricName: 'rate-limit-v2', sampledRequestsEnabled: true },
          },
        ],
      });
      new wafv2.CfnWebACLAssociation(this, 'ApiWebAclAssociationV2', {
        resourceArn: alb.loadBalancerArn,
        webAclArn: webAcl.attrArn,
      });

      this.addAlarms({ appAsg, apiTargetGroup, alb, popLogQueue, deadLetterQueue, database });
      this.addDashboard({ prefix, envName, appAsg, apiTargetGroup, alb, popLogQueue, deadLetterQueue, database });
      new cdk.CfnOutput(this, 'ApiDnsTarget', { value: alb.loadBalancerDnsName });
      new cdk.CfnOutput(this, 'AppAutoScalingGroupName', { value: appAsg.autoScalingGroupName });
    }

    const amplifySsrAppUrl = `https://${dashboardBranch}.${webApp.attrDefaultDomain}`;
    new cdk.CfnOutput(this, 'ApiUrl', { value: apiPublicUrl });
    new cdk.CfnOutput(this, 'AppUrl', { value: rootDomain ? `https://${rootDomain}` : amplifySsrAppUrl });
    new cdk.CfnOutput(this, 'MediaUrl', { value: mediaPublicUrl });
    new cdk.CfnOutput(this, 'MediaDnsTarget', { value: mediaDistribution.distributionDomainName });
    new cdk.CfnOutput(this, 'AmplifyDefaultDomain', { value: webApp.attrDefaultDomain });
    new cdk.CfnOutput(this, 'AmplifyAppId', { value: webApp.attrAppId });
    new cdk.CfnOutput(this, 'AmplifySsrAppId', { value: webApp.attrAppId });
    new cdk.CfnOutput(this, 'AmplifySsrAppUrl', { value: amplifySsrAppUrl });
    new cdk.CfnOutput(this, 'AmplifyBranch', { value: dashboardBranch });
    new cdk.CfnOutput(this, 'DnsInstructions', {
      value: rootDomain
        ? `Create DNS: root A ALIAS to Amplify; api ALIAS/CNAME to ALB if configured; media CNAME to CloudFront if configured.`
        : `No custom domain yet. Use ApiUrl, AppUrl, and MediaUrl outputs. Add ROOT_DOMAIN and ACM certs later, then redeploy.`,
    });
    new cdk.CfnOutput(this, 'ApiRepositoryUri', { value: apiRepository.repositoryUri });
    new cdk.CfnOutput(this, 'WorkerRepositoryUri', { value: workerRepository.repositoryUri });
    new cdk.CfnOutput(this, 'ApiImageParameterName', { value: apiImageParameter.parameterName });
    new cdk.CfnOutput(this, 'WorkerImageParameterName', { value: workerImageParameter.parameterName });
    new cdk.CfnOutput(this, 'ApplicationLogGroupName', { value: applicationLogGroup.logGroupName });
    new cdk.CfnOutput(this, 'OpsTopicArn', { value: opsTopic.topicArn });
    new cdk.CfnOutput(this, 'CloudFrontPrivateKeySecretArn', { value: cloudFrontPrivateKeySecret.secretArn });
  }

  private createInstanceRole(props: {
    id: string;
    repository: ecr.Repository;
    logGroup: logs.LogGroup;
    imageParameter: ssm.StringParameter;
    databaseSecret: secretsmanager.ISecret;
    jwtSecret?: secretsmanager.Secret;
    cloudFrontSecret?: secretsmanager.Secret;
    mediaBucket?: s3.Bucket;
    sendQueue?: sqs.Queue;
    consumeQueue?: sqs.Queue;
    consumeQueueDlq?: sqs.Queue;
  }) {
    const role = new iam.Role(this, props.id, { assumedBy: new iam.ServicePrincipal('ec2.amazonaws.com') });
    role.addManagedPolicy(iam.ManagedPolicy.fromAwsManagedPolicyName('AmazonSSMManagedInstanceCore'));
    role.addManagedPolicy(iam.ManagedPolicy.fromAwsManagedPolicyName('CloudWatchAgentServerPolicy'));
    props.repository.grantPull(role);
    props.logGroup.grantWrite(role);
    props.imageParameter.grantRead(role);
    props.databaseSecret.grantRead(role);
    props.jwtSecret?.grantRead(role);
    props.cloudFrontSecret?.grantRead(role);
    props.mediaBucket?.grantReadWrite(role);
    props.sendQueue?.grantSendMessages(role);
    props.consumeQueue?.grantConsumeMessages(role);
    props.consumeQueueDlq?.grantConsumeMessages(role);
    role.addToPolicy(new iam.PolicyStatement({ actions: ['ecr:GetAuthorizationToken'], resources: ['*'] }));
    role.addToPolicy(new iam.PolicyStatement({ actions: ['cloudwatch:PutMetricData'], resources: ['*'] }));
    return role;
  }

  private createCombinedAsg(props: {
    vpc: ec2.Vpc;
    role: iam.Role;
    securityGroup: ec2.SecurityGroup;
    database: rds.DatabaseInstance;
    jwtSecret: secretsmanager.Secret;
    cloudFrontPrivateKeySecret: secretsmanager.Secret;
    apiImageParameter: ssm.StringParameter;
    workerImageParameter: ssm.StringParameter;
    logGroupName: string;
    apiEnvironment: Record<string, string>;
    workerEnvironment: Record<string, string>;
  }) {
    const userData = ec2.UserData.forLinux();
    userData.addCommands(
      'dnf install -y docker amazon-cloudwatch-agent python3',
      'systemctl enable --now docker',
      'mkdir -p /etc/orion /opt/aws/amazon-cloudwatch-agent/etc',
      'chmod 700 /etc/orion',
      "printf 'PasswordAuthentication no\\nPermitRootLogin no\\n' > /etc/ssh/sshd_config.d/99-orion.conf",
      'systemctl restart sshd',
      "cat > /opt/aws/amazon-cloudwatch-agent/etc/amazon-cloudwatch-agent.json <<'CW'",
      JSON.stringify({
        metrics: {
          namespace: 'CWAgent',
          append_dimensions: { AutoScalingGroupName: '${aws:AutoScalingGroupName}' },
          aggregation_dimensions: [['AutoScalingGroupName']],
          metrics_collected: {
            mem: { measurement: ['mem_used_percent'] },
            disk: { measurement: ['used_percent'], resources: ['/'] },
          },
        },
      }),
      'CW',
      '/opt/aws/amazon-cloudwatch-agent/bin/amazon-cloudwatch-agent-ctl -a fetch-config -m ec2 -s -c file:/opt/aws/amazon-cloudwatch-agent/etc/amazon-cloudwatch-agent.json',
    );
    const addService = (service: 'api' | 'worker', parameter: ssm.StringParameter, environment: Record<string, string>) => {
      const envLines = Object.entries(environment).map(([key, value]) => `${key}=${value}`);
      userData.addCommands(
        `cat > /opt/orion-${service}.sh <<'SCRIPT'`,
        '#!/usr/bin/env bash',
        'set -euo pipefail',
        `IMAGE_URI=$(aws ssm get-parameter --name '${parameter.parameterName}' --query Parameter.Value --output text --region '${this.region}')`,
        `DB_SECRET=$(aws secretsmanager get-secret-value --secret-id '${props.database.secret!.secretArn}' --query SecretString --output text --region '${this.region}')`,
        `DATABASE_URL=$(DB_SECRET="$DB_SECRET" DB_HOST='${props.database.dbInstanceEndpointAddress}' DB_PORT='${props.database.dbInstanceEndpointPort}' python3 -c "import json, os, urllib.parse; s=json.loads(os.environ['DB_SECRET']); print('postgresql://%s:%s@%s:%s/orion?schema=public' % (urllib.parse.quote(s['username']), urllib.parse.quote(s['password']), os.environ['DB_HOST'], os.environ['DB_PORT']))")`,
        ...(service === 'api' ? [
          `JWT_SECRET=$(aws secretsmanager get-secret-value --secret-id '${props.jwtSecret.secretArn}' --query SecretString --output text --region '${this.region}' | python3 -c "import json,sys; raw=sys.stdin.read(); print(json.loads(raw)['value'] if raw.strip().startswith('{') else raw)")`,
          `aws secretsmanager get-secret-value --secret-id '${props.cloudFrontPrivateKeySecret.secretArn}' --query SecretString --output text --region '${this.region}' > /etc/orion/cloudfront.pem`,
          'chmod 600 /etc/orion/cloudfront.pem',
        ] : []),
        `cat > /etc/orion/${service}.env <<EOF`,
        'DATABASE_URL=$DATABASE_URL',
        ...(service === 'api' ? ['JWT_SECRET=$JWT_SECRET', 'CLOUDFRONT_PRIVATE_KEY_FILE=/etc/orion/cloudfront.pem'] : []),
        ...envLines,
        'NODE_ENV=production',
        `AWS_REGION=${this.region}`,
        `AWS_DEFAULT_REGION=${this.region}`,
        'EOF',
        `chmod 600 /etc/orion/${service}.env`,
        `aws ecr get-login-password --region '${this.region}' | docker login --username AWS --password-stdin "${'$'}{IMAGE_URI%%/*}"`,
        'for i in $(seq 1 30); do docker pull "$IMAGE_URI" && break; sleep 20; done',
        `docker rm -f orion-${service} || true`,
        `exec docker run --name orion-${service} --env-file /etc/orion/${service}.env ${service === 'api' ? '-p 3001:3001 -v /etc/orion/cloudfront.pem:/etc/orion/cloudfront.pem:ro' : ''} --log-driver=awslogs --log-opt awslogs-region=${this.region} --log-opt awslogs-group=${props.logGroupName} --log-opt awslogs-stream=${service}-$(hostname) "$IMAGE_URI"`,
        'SCRIPT',
        `chmod +x /opt/orion-${service}.sh`,
        `cat > /etc/systemd/system/orion-${service}.service <<EOF`,
        '[Unit]',
        'After=docker.service',
        'Requires=docker.service',
        '[Service]',
        `ExecStart=/opt/orion-${service}.sh`,
        'Restart=always',
        'RestartSec=5',
        '[Install]',
        'WantedBy=multi-user.target',
        'EOF',
        'systemctl daemon-reload',
        `systemctl enable --now orion-${service}`,
      );
    };
    addService('api', props.apiImageParameter, props.apiEnvironment);
    addService('worker', props.workerImageParameter, props.workerEnvironment);
    userData.addCommands(
      "cat > /opt/orion-migrate.sh <<'SCRIPT'",
      '#!/usr/bin/env bash',
      'set -euo pipefail',
      'IMAGE_URI="$1"',
      `aws ecr get-login-password --region '${this.region}' | docker login --username AWS --password-stdin "${'$'}{IMAGE_URI%%/*}"`,
      'docker pull "$IMAGE_URI"',
      'docker run --rm --env-file /etc/orion/api.env "$IMAGE_URI" bash scripts/migrate-db.sh',
      'SCRIPT',
      'chmod +x /opt/orion-migrate.sh',
    );

    const launchTemplate = new ec2.LaunchTemplate(this, 'AppLaunchTemplate', {
      instanceType: ec2.InstanceType.of(ec2.InstanceClass.T4G, ec2.InstanceSize.SMALL),
      machineImage: ec2.MachineImage.latestAmazonLinux2023({ cpuType: ec2.AmazonLinuxCpuType.ARM_64 }),
      role: props.role,
      securityGroup: props.securityGroup,
      userData,
      keyPair: ec2.KeyPair.fromKeyPairName(this, 'DebugKey', 'orion-debug'),
      associatePublicIpAddress: true,
      requireImdsv2: true,
    });
    return new autoscaling.AutoScalingGroup(this, 'AppAsg', {
      autoScalingGroupName: 'orion-app',
      vpc: props.vpc,
      vpcSubnets: { subnetType: ec2.SubnetType.PUBLIC },
      launchTemplate,
      minCapacity: 1,
      maxCapacity: 3,
      healthCheck: autoscaling.HealthCheck.elb({ grace: Duration.minutes(10) }),
      updatePolicy: autoscaling.UpdatePolicy.rollingUpdate({ minInstancesInService: 1, maxBatchSize: 1 }),
    });
  }

  private addAlarms(props: {
    appAsg: autoscaling.AutoScalingGroup;
    apiTargetGroup: elbv2.ApplicationTargetGroup;
    alb: elbv2.ApplicationLoadBalancer;
    popLogQueue: sqs.Queue;
    deadLetterQueue: sqs.Queue;
    database: rds.DatabaseInstance;
  }) {
    const asgCpu = (asg: autoscaling.AutoScalingGroup, id: string) =>
      new cloudwatch.Alarm(this, id, {
        metric: new cloudwatch.Metric({
          namespace: 'AWS/EC2',
          metricName: 'CPUUtilization',
          statistic: 'Average',
          period: Duration.minutes(1),
          dimensionsMap: { AutoScalingGroupName: asg.autoScalingGroupName },
        }),
        threshold: 80,
        evaluationPeriods: 3,
        comparisonOperator: cloudwatch.ComparisonOperator.GREATER_THAN_THRESHOLD,
      });
    const asgMemory = (asg: autoscaling.AutoScalingGroup, id: string) =>
      new cloudwatch.Alarm(this, id, {
        metric: new cloudwatch.Metric({
          namespace: 'CWAgent',
          metricName: 'mem_used_percent',
          statistic: 'Average',
          period: Duration.minutes(1),
          dimensionsMap: { AutoScalingGroupName: asg.autoScalingGroupName },
        }),
        threshold: 85,
        evaluationPeriods: 3,
        comparisonOperator: cloudwatch.ComparisonOperator.GREATER_THAN_THRESHOLD,
      });

    asgCpu(props.appAsg, 'AppCpuAlarm');
    asgMemory(props.appAsg, 'AppMemoryAlarm');

    new cloudwatch.Alarm(this, 'ApiUnhealthyTargetsAlarm', {
      metric: props.apiTargetGroup.metricUnhealthyHostCount(),
      threshold: 0,
      evaluationPeriods: 2,
      comparisonOperator: cloudwatch.ComparisonOperator.GREATER_THAN_THRESHOLD,
    });
    new cloudwatch.Alarm(this, 'Alb5xxAlarm', {
      metric: props.alb.metricHttpCodeElb(elbv2.HttpCodeElb.ELB_5XX_COUNT),
      threshold: 5,
      evaluationPeriods: 2,
      comparisonOperator: cloudwatch.ComparisonOperator.GREATER_THAN_THRESHOLD,
    });
    new cloudwatch.Alarm(this, 'AlbLatencyAlarm', {
      metric: props.alb.metricTargetResponseTime({ statistic: 'p95' }),
      threshold: 2,
      evaluationPeriods: 3,
      comparisonOperator: cloudwatch.ComparisonOperator.GREATER_THAN_THRESHOLD,
    });
    new cloudwatch.Alarm(this, 'PopQueueAgeAlarm', {
      metric: props.popLogQueue.metricApproximateAgeOfOldestMessage(),
      threshold: 300,
      evaluationPeriods: 2,
      comparisonOperator: cloudwatch.ComparisonOperator.GREATER_THAN_THRESHOLD,
    });
    new cloudwatch.Alarm(this, 'PopQueueDepthAlarm', {
      metric: props.popLogQueue.metricApproximateNumberOfMessagesVisible(),
      threshold: 5000,
      evaluationPeriods: 3,
      comparisonOperator: cloudwatch.ComparisonOperator.GREATER_THAN_THRESHOLD,
    });
    new cloudwatch.Alarm(this, 'PopDlqAlarm', {
      metric: props.deadLetterQueue.metricApproximateNumberOfMessagesVisible(),
      threshold: 0,
      evaluationPeriods: 1,
      comparisonOperator: cloudwatch.ComparisonOperator.GREATER_THAN_THRESHOLD,
    });
    new cloudwatch.Alarm(this, 'DatabaseCpuAlarm', {
      metric: props.database.metricCPUUtilization(),
      threshold: 80,
      evaluationPeriods: 3,
      comparisonOperator: cloudwatch.ComparisonOperator.GREATER_THAN_THRESHOLD,
    });
    new cloudwatch.Alarm(this, 'DatabaseFreeStorageAlarm', {
      metric: props.database.metricFreeStorageSpace(),
      threshold: 4 * 1024 * 1024 * 1024,
      evaluationPeriods: 2,
      comparisonOperator: cloudwatch.ComparisonOperator.LESS_THAN_THRESHOLD,
    });
    new cloudwatch.Alarm(this, 'DatabaseConnectionsAlarm', {
      metric: props.database.metricDatabaseConnections(),
      threshold: 60,
      evaluationPeriods: 2,
      comparisonOperator: cloudwatch.ComparisonOperator.GREATER_THAN_THRESHOLD,
    });
  }

  private addDashboard(props: {
    prefix: string;
    envName: string;
    appAsg: autoscaling.AutoScalingGroup;
    apiTargetGroup: elbv2.ApplicationTargetGroup;
    alb: elbv2.ApplicationLoadBalancer;
    popLogQueue: sqs.Queue;
    deadLetterQueue: sqs.Queue;
    database: rds.DatabaseInstance;
  }) {
    const orionMetric = (metricName: string) =>
      new cloudwatch.Metric({
        namespace: `Orion/${props.envName}`,
        metricName,
        statistic: 'Sum',
        period: Duration.minutes(1),
        dimensionsMap: { Environment: props.envName },
      });

    new cloudwatch.Dashboard(this, 'OperationsDashboard', {
      dashboardName: props.prefix,
      widgets: [
        [
          new cloudwatch.GraphWidget({ title: 'Heartbeat success', left: [orionMetric('HeartbeatSuccess')] }),
          new cloudwatch.GraphWidget({
            title: 'Online devices',
            left: [
              new cloudwatch.Metric({
                namespace: `Orion/${props.envName}`,
                metricName: 'OnlineDevices',
                statistic: 'Average',
                period: Duration.minutes(1),
                dimensionsMap: { Environment: props.envName },
              }),
            ],
          }),
        ],
        [
          new cloudwatch.GraphWidget({
            title: 'PoP enqueue / consume',
            left: [orionMetric('PopLogsEnqueued'), orionMetric('PopLogsConsumed')],
          }),
          new cloudwatch.GraphWidget({
            title: 'Queue lag',
            left: [props.popLogQueue.metricApproximateAgeOfOldestMessage(), props.popLogQueue.metricApproximateNumberOfMessagesVisible()],
          }),
        ],
        [
          new cloudwatch.GraphWidget({ title: 'Media download failures', left: [orionMetric('MediaDownloadFailures')] }),
          new cloudwatch.GraphWidget({ title: 'Billing processing', left: [orionMetric('BillingWebhookProcessed'), orionMetric('BillingWebhookFailure'), orionMetric('BillingWebhookInvalid'), orionMetric('BillingReconciliationSuccess')] }),
          new cloudwatch.GraphWidget({ title: 'DLQ', left: [props.deadLetterQueue.metricApproximateNumberOfMessagesVisible()] }),
        ],
        [
          new cloudwatch.GraphWidget({ title: 'ALB 5xx / latency', left: [props.alb.metricHttpCodeElb(elbv2.HttpCodeElb.ELB_5XX_COUNT)], right: [props.alb.metricTargetResponseTime()] }),
          new cloudwatch.GraphWidget({ title: 'RDS CPU / connections', left: [props.database.metricCPUUtilization()], right: [props.database.metricDatabaseConnections()] }),
        ],
      ],
    });
  }
}
